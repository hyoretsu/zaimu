import { afterAll, beforeAll, expect, test } from "bun:test";
import {
	addBookRefund,
	type CreditBook,
	materializeBookInstallments,
	newBookPurchase,
} from "@zaimu/finance/credit-book";
import { Client } from "pg";
import { financialDate } from "~/shared/application/financial-date";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { seedCreditOverviewUser } from "./credit-overview-seed";

const url = requireFixtureUrl("DATABASE_URL");
const userId = "cand-user";
const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const asOf = new Date("2026-12-01T15:00:00Z");
let client: Client;
let credit: typeof import("../application/normalized-credit-book");
let candidates: typeof import("../application/credit-card-schedule-candidates");
let materialize: typeof import("../application/materialize-credit-card-schedules");

beforeAll(async () => {
	process.env.DATABASE_URL = url;
	process.env.BETTER_AUTH_SECRET ??= "local-schedule-candidates-secret-123456789";
	process.env.BETTER_AUTH_URL ??= "http://localhost:3333";
	client = new Client({ connectionString: url });
	await client.connect();
	await installContractFixture(
		client,
		await Bun.file(
			new URL("../../../../../packages/sql/out/prisma/contract.json", import.meta.url),
		).json(),
	);
	await client.query(
		`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
		[userId, `${userId}@example.test`],
	);
	// Random seeds reference rows that do not exist (recurrences, settled purchases) on purpose.
	await client.query("SET session_replication_role = replica");
	for (const seedNumber of seeds) await seedCreditOverviewUser(client, `rnd-${seedNumber}`, seedNumber);
	// Refund variants the generator never produces: cancellation by policy and by explicit numbers.
	await client.query(
		`UPDATE "CreditRefundRecord" r SET "canceledInstallmentNumbers"=NULL,"cancellationEligible"=true,"policy"='CANCEL_FUTURE_INSTALLMENTS',"deletedAt"=NULL,"amount"=p."totalAmount" FROM "CreditPurchaseRecord" p WHERE p."id"=r."purchaseId" AND abs(hashtext(r."id"))%3=0`,
	);
	await client.query(
		`UPDATE "CreditRefundRecord" r SET "canceledInstallmentNumbers"=(SELECT json_agg(plan."number") FROM "CreditInstallmentPlan" plan WHERE plan."purchaseId"=p."id" AND plan."number">1 AND abs(hashtext(r."id"||plan."number"::text))%2=0),"deletedAt"=NULL,"amount"=p."totalAmount" FROM "CreditPurchaseRecord" p WHERE p."id"=r."purchaseId" AND abs(hashtext(r."id"))%3=1`,
	);
	credit = await import("../application/normalized-credit-book");
	candidates = await import("../application/credit-card-schedule-candidates");
	materialize = await import("../application/materialize-credit-card-schedules");
});
afterAll(async () => {
	await client?.end();
	await closeDatabase();
});

async function createCard(id: string) {
	await client.query(
		`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ($1,$2,$1,'CREDIT_CARD')`,
		[`${id}-account`, userId],
	);
	await client.query(
		`INSERT INTO "CreditCard" ("id","financialAccountId","creditLimit","statementDay","dueDay") VALUES ($1,$2,5000,10,20)`,
		[id, `${id}-account`],
	);
}
/** Books a 6x purchase made in January (only installment 1 exists), then refunds it fully on 2026-01-08 (before the 2026-01-10 closing). */
async function refundedCard(id: string, refund: { canceledInstallmentNumbers?: number[] }) {
	await createCard(id);
	await credit.mutateCreditBook(
		userId,
		id,
		book => {
			const purchase = newBookPurchase(
				book,
				{
					description: "Compra estornada",
					installments: 6,
					purchaseDate: "2026-01-05",
					totalAmount: 600,
				},
				undefined,
				{ materialize: false },
			);
			addBookRefund(book, purchase.id, {
				creditDate: "2026-01-08",
				policy: "CANCEL_FUTURE_INSTALLMENTS",
				...refund,
			});
		},
		"2026-01-06",
	);
}
const records = async (id: string) =>
	(
		await client.query(
			`SELECT i."number", i."statementId", i."amount"::text, i."occurrenceDate"::text FROM "CreditInstallmentRecord" i JOIN "CreditPurchaseRecord" p ON p."id"=i."purchaseId" WHERE p."creditCardId"=$1 ORDER BY i."number"`,
			[id],
		)
	).rows;
const isCandidate = async (id: string) =>
	(await candidates.loadCreditCardScheduleCandidates(asOf, [id])).length === 1;

const refundCases: [string, { canceledInstallmentNumbers?: number[] }][] = [
	["policy-based cancellation of future installments", {}],
	["explicit canceled installment numbers", { canceledInstallmentNumbers: [2, 3, 4, 5, 6] }],
];
for (const [name, refund] of refundCases) {
	test(`refunded purchase (${name}) is not a perpetual schedule candidate`, async () => {
		const id = `cand-${name.split(" ")[0]}`;
		await refundedCard(id, refund);
		const before = await records(id);
		expect(before.map(row => row.number)).toEqual([1]);
		// Installments 2-6 were canceled by the refund: nothing will ever materialize them.
		const first = await materialize.materializeCreditCardSchedules(asOf, [id]);
		const second = await materialize.materializeCreditCardSchedules(asOf, [id]);
		expect(await records(id)).toEqual(before);
		expect(first.userIds).toEqual([]);
		expect(second.userIds).toEqual([]);
		expect(await isCandidate(id)).toBe(false);
	});
}

// The query this module used before refunds were taken into account: every plan row without a record is due.
const legacyDueSql = `SELECT DISTINCT p."creditCardId",(p."purchaseDate"+make_interval(months=>plan."number"-1))::date::text AS "occurrenceDate" FROM "CreditPurchaseRecord" p JOIN "CreditInstallmentPlan" plan ON plan."purchaseId"=p."id" LEFT JOIN "CreditInstallmentRecord" item ON item."purchaseId"=p."id" AND item."number"=plan."number" WHERE p."creditCardId"=ANY($1) AND (p."purchaseDate"+make_interval(months=>plan."number"-1))::date <= ($2::jsonb->>p."creditCardId")::date AND item."id" IS NULL`;
async function legacyCandidates(at: Date) {
	const cards = await queryRaw<{
		id: string;
		userId: string;
		preferredCountry: string | null;
		preferredTimeZone: string | null;
	}>(
		`SELECT c."id",a."userId",u."preferredCountry",u."preferredTimeZone" FROM "CreditCard" c JOIN "FinancialAccount" a ON a."id"=c."financialAccountId" JOIN "user" u ON u."id"=a."userId"`,
	);
	const through = Object.fromEntries(
		cards.map(card => [card.id, financialDate(at, card.preferredCountry, card.preferredTimeZone)]),
	);
	const due = await queryRaw<{ creditCardId: string; occurrenceDate: string }>(legacyDueSql, [
		cards.map(card => card.id),
		JSON.stringify(through),
	]);
	const dueCards = new Set(
		due.filter(row => row.occurrenceDate <= through[row.creditCardId]!).map(r => r.creditCardId),
	);
	return cards.filter(card => dueCards.has(card.id)).map(card => ({ ...card, through: through[card.id]! }));
}

/** Installments of a card, independent of random ids: statement identity is its closing and due dates. */
function normalized(book: Pick<CreditBook, "installments" | "statements">) {
	const statements = new Map(book.statements.map(statement => [statement.id, statement]));
	return book.installments
		.map(item => {
			const statement = statements.get(item.statementId)!;
			return [
				item.purchaseId,
				item.number,
				item.amountCents,
				item.occurrenceDate,
				statement.statementDate,
				statement.dueDate,
				item.settledByPurchaseId,
			].join("|");
		})
		.sort();
}
async function storedInstallments(cardId: string, owner: string) {
	return normalized(await credit.loadCreditBook(queryRaw, owner, cardId, false, false));
}

/** Copies every credit table so the old and the new pipeline start from byte-identical data. */
async function snapshot() {
	const tables = (
		await client.query<{ table_name: string }>(
			`SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'Credit%'`,
		)
	).rows.map(row => row.table_name);
	for (const table of tables) await client.query(`CREATE TABLE "snap_${table}" AS TABLE "${table}"`);
	return {
		async drop() {
			for (const table of tables) await client.query(`DROP TABLE "snap_${table}"`);
		},
		async restore() {
			for (const table of tables) {
				await client.query(`DELETE FROM "${table}"`);
				await client.query(`INSERT INTO "${table}" SELECT * FROM "snap_${table}"`);
			}
		},
	};
}
const materializeCard = (card: { id: string; userId: string; through: string }) =>
	credit.mutateCreditBook(
		card.userId,
		card.id,
		book => {
			const before = book.installments.length;
			materializeBookInstallments(book, card.through);
			return book.installments.length !== before;
		},
		card.through,
	);
async function dumpAll(cards: { id: string; userId: string }[]) {
	return new Map(
		await Promise.all(
			cards.map(async card => [card.id, await storedInstallments(card.id, card.userId)] as const),
		),
	);
}

test("random books: new candidates write exactly what the old pipeline wrote for every card still due", async () => {
	const stats = {
		added: 0,
		dropped: 0,
		errors: 0,
		kept: 0,
		legacy: 0,
		now: 0,
		recomposeOnly: 0,
		remainingFalse: 0,
	};
	for (const day of ["2026-03-15", "2026-06-10", "2026-10-04", "2026-12-01"]) {
		const at = new Date(`${day}T15:00:00Z`);
		const legacy = await legacyCandidates(at);
		const current = await candidates.loadCreditCardScheduleCandidates(at);
		const currentIds = new Set(current.map(card => card.id));
		expect(current.every(card => legacy.some(old => old.id === card.id))).toBe(true);
		stats.legacy += legacy.length;
		stats.now += current.length;
		const everything = await queryRaw<{ id: string; userId: string }>(
			`SELECT c."id",a."userId" FROM "CreditCard" c JOIN "FinancialAccount" a ON a."id"=c."financialAccountId"`,
		);
		const saved = await snapshot();
		const initial = await dumpAll(everything);
		// Old pipeline: every plan row without a record makes its card a candidate.
		const oldFailures = new Set<string>();
		for (const card of legacy) await materializeCard(card).catch(() => oldFailures.add(card.id));
		const oldState = await dumpAll(everything);
		await saved.restore();
		expect(await dumpAll(everything)).toEqual(initial);
		// New pipeline: the production entry point, card by card so an invalid book cannot hide others.
		const newFailures = new Set<string>();
		for (const card of current)
			await materialize
				.materializeCreditCardSchedules(at, [card.id])
				.catch(() => newFailures.add(card.id));
		const newState = await dumpAll(everything);
		await saved.restore();
		await saved.drop();
		stats.errors += oldFailures.size;
		for (const card of legacy) {
			const keys = (rows: string[]) => new Set(rows.map(row => row.split("|").slice(0, 2).join("|")));
			const known = keys(initial.get(card.id)!);
			const added = oldState
				.get(card.id)!
				.filter(row => !known.has(row.split("|").slice(0, 2).join("|")));
			if (currentIds.has(card.id)) {
				stats.kept++;
				expect(newFailures.has(card.id)).toBe(oldFailures.has(card.id));
				expect(newState.get(card.id)).toEqual(oldState.get(card.id)!);
				if (!added.length) stats.remainingFalse++;
				else stats.added += added.length;
			} else {
				stats.dropped++;
				// A dropped card must have nothing to create, nor any error to report.
				expect(added).toEqual([]);
				expect(oldFailures.has(card.id)).toBe(false);
				expect(newState.get(card.id)).toEqual(initial.get(card.id)!);
				if (oldState.get(card.id)!.join() !== initial.get(card.id)!.join()) stats.recomposeOnly++;
			}
		}
		// Cards outside the old candidate set are untouched by both pipelines.
		for (const card of everything)
			if (!legacy.some(old => old.id === card.id))
				expect(newState.get(card.id)).toEqual(initial.get(card.id)!);
	}
	expect(stats.dropped).toBeGreaterThan(0);
	expect(stats.added).toBeGreaterThan(0);
});
