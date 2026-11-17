import { afterAll, beforeAll, expect, test } from "bun:test";
import { addBookRefund, newBookPurchase, replayCreditBook } from "@zaimu/finance/credit-book";
import { paymentStatement } from "@zaimu/finance/credit-card";
import { listedRecurrenceStatements } from "@zaimu/finance/recurrence-projection";
import { cardPaymentAmount } from "@zaimu/finance/transaction-money";
import { Client } from "pg";
import { getQueryMetrics, withQueryMetrics } from "sql";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("NORMALIZED_PURCHASE_TEST_URL");
const userId = "statement-reads-user";
const cards = ["statement-reads-plain", "statement-reads-ignored"] as const;
let client: Client;
let reads: typeof import("../application/statement-reads");
let normalized: typeof import("../application/normalized-credit-book");
let projection: typeof import("~/modules/recurring/application/project-credit-book");
let cursors: typeof import("../application/statement-cursor");
let sql: typeof import("~/shared/infra/sql");

beforeAll(async () => {
	process.env.DATABASE_URL = url;
	process.env.BETTER_AUTH_SECRET = "local-statement-reads-secret-123456789";
	process.env.REDIS_URL = requireFixtureUrl("CACHE_TEST_REDIS_URL");
	process.env.BETTER_AUTH_URL = "http://localhost:3333";
	reads = await import("../application/statement-reads");
	normalized = await import("../application/normalized-credit-book");
	projection = await import("~/modules/recurring/application/project-credit-book");
	cursors = await import("../application/statement-cursor");
	sql = await import("~/shared/infra/sql");
	client = new Client({ connectionString: url });
	await client.connect();
	await client.query(
		`INSERT INTO "user" ("id","email","name") VALUES ('${userId}','statement-reads@example.test','Reads')`,
	);
	await client.query(
		`INSERT INTO "FinancialInstitution" ("id","userId","name","normalizedName") VALUES ('statement-reads-bank','${userId}','Bank','bank')`,
	);
	for (const [index, card] of cards.entries()) {
		await client.query(
			`INSERT INTO "FinancialAccount" ("id","userId","name","type","institutionId") VALUES ('${card}-account','${userId}','Card ${index}','CREDIT_CARD','statement-reads-bank')`,
		);
		await client.query(
			`INSERT INTO "CreditCard" ("id","financialAccountId","creditLimit","statementDay","dueDay","ignoreStatementsBefore") VALUES ('${card}','${card}-account',50000,${20 + index},${27 + index},${index ? "'2026-04-01'" : "NULL"})`,
		);
		await normalized.mutateCreditBook(userId, card, book => {
			const dates = [
				"2026-01-05",
				"2026-02-21",
				"2026-03-30",
				"2026-05-02",
				"2026-06-15",
				"2026-08-09",
				"2026-09-30",
			];
			const purchases = dates.map((date, position) =>
				newBookPurchase(book, {
					description: `Purchase ${position}`,
					installments: [1, 3, 12, 2, 6, 1, 4][position]!,
					purchaseDate: date,
					totalAmount: 120 + position * 90,
				}),
			);
			addBookRefund(book, purchases[1]!.id, { amount: 50, creditDate: "2026-04-10" });
			addBookRefund(book, purchases[4]!.id, {
				canceledInstallmentNumbers: [4, 5, 6],
				creditDate: "2026-09-10",
			});
		});
		await client.query(
			`INSERT INTO "Transaction" ("id","userId","amount","paymentAmount","date","type","paymentCreditCardId") VALUES
			 ('${card}-pay-1','${userId}',100,100,'2026-03-01','EXPENSE','${card}'),
			 ('${card}-pay-2','${userId}',250,250,'2026-07-20','EXPENSE','${card}'),
			 ('${card}-pay-3','${userId}',80,80,'2027-01-20','EXPENSE','${card}')`,
		);
	}
	// Adjustments and charges change statement totals and carries independently of purchases.
	for (const card of cards) {
		await client.query(
			`UPDATE "CreditCardStatement" SET "manualTotalAmount"=333.33 WHERE "id"=(SELECT "id" FROM "CreditCardStatement" WHERE "creditCardId"=$1 ORDER BY "statementDate" OFFSET 3 LIMIT 1)`,
			[card],
		);
		await client.query(
			`INSERT INTO "CreditStatementCharge" ("id","statementId","chargeDate","description","amount","isSettled")
			 SELECT $1||'-fee-'||n, "id", "statementDate", 'Fee', 12.5*n, n=2 FROM (SELECT "id","statementDate",row_number() OVER (ORDER BY "statementDate") n FROM "CreditCardStatement" WHERE "creditCardId"=$1) s WHERE n IN (2,4,5)`,
			[card],
		);
	}
	// Only the first card has forecasts: both the unchanged and the projected listing are covered.
	await client.query(
		`INSERT INTO "Recurrence" ("id","userId","creditCardId","movement","name","amount","startDate","unit","dayOfMonth","installments") VALUES ('statement-reads-subscription','${userId}','${cards[0]}','CARD_PURCHASE','Subscription',39.9,'2026-10-01','MONTH',12,2)`,
	);
});
afterAll(async () => {
	await client?.query(`DELETE FROM "user" WHERE "id"='${userId}'`);
	await client?.end();
	await sql?.closeDatabase();
});

/** Recurrence forecasts are created at request time; their creation stamps differ between any two reads. */
// The reference predates data sharing: ownership fields on purchases are compared in shared-credit-cards.integration.test.ts.
const sharingFields = new Set(["access", "ownerId"]);
const stable = (value: unknown) =>
	JSON.stringify(value, (key, item) =>
		sharingFields.has(key)
			? undefined
			: item &&
				  typeof item === "object" &&
				  [(item as { id?: unknown }).id, (item as { purchaseId?: unknown }).purchaseId].some(id =>
						String(id).startsWith("forecast:"),
				  )
				? { ...item, createdAt: null, updatedAt: null }
				: item,
	);

/** The controller exactly as it was before: full book in a transaction, replay twice, sequential recurrence reads. */
async function referencePage(cardId: string, query: { cursor?: string; isPaid?: boolean; limit?: number }) {
	const existingBook = await normalized.readCreditBook(userId, cardId, false);
	const book = await projection.projectRecurringCreditBook(existingBook);
	const cursor = query.cursor ? cursors.decodeStatementCursor(query.cursor, query.isPaid) : null;
	const rows = listedRecurrenceStatements(existingBook, book)
		.filter(s => query.isPaid === undefined || s.isPaid === query.isPaid)
		.toSorted((a, b) => b.statementDate.localeCompare(a.statementDate) || b.id.localeCompare(a.id))
		.filter(
			s =>
				!cursor ||
				s.statementDate < cursor.statementDate.slice(0, 10) ||
				(s.statementDate === cursor.statementDate.slice(0, 10) && s.id < cursor.id),
		);
	const limit = query.limit ?? 24;
	const items = rows.slice(0, limit);
	const last = items.at(-1);
	const hasMore = rows.length > limit;
	return {
		hasMore,
		items,
		nextCursor:
			hasMore && last
				? cursors.encodeStatementCursor({
						filter: cursors.statementFilterKey(query.isPaid),
						id: last.id,
						statementDate: last.statementDate,
					})
				: null,
	};
}
async function referenceDetail(cardId: string, statementId: string) {
	const book = await projection.projectRecurringCreditBook(
		await normalized.readCreditBook(userId, cardId, false),
	);
	const statements = replayCreditBook(book).statements;
	const statement = statements.find(s => s.id === statementId);
	if (!statement) throw new Error("Fatura não encontrada");
	const paymentIds = book.payments
		.filter(payment => paymentStatement(statements, new Date(payment.date))?.id === statement.id)
		.map(payment => payment.id);
	const paymentRows = paymentIds.length
		? await sql.queryRaw<{
				id: string;
				amount: number;
				date: Date;
				time: string | null;
				description: string | null;
				bookingCurrency: string | null;
				conversionSource: string | null;
				paymentAmount: number | null;
			}>(
				`SELECT "id","amount","date","time","description","bookingCurrency","conversionSource","paymentAmount" FROM "Transaction" WHERE "paymentCreditCardId"=$1 AND "userId"=$2 AND "id"=ANY($3::varchar[])`,
				[cardId, book.card.userId, paymentIds],
			)
		: [];
	return {
		...statement,
		payments: paymentRows
			.filter(p => paymentStatement(statements, p.date)?.id === statement.id)
			.map(p => ({
				...p,
				amount: Number(p.amount),
				destinationAmount: String(cardPaymentAmount(p, book.card.currency)),
				destinationCurrency: book.card.currency ?? "BRL",
				paymentCreditCardId: cardId,
				type: "EXPENSE",
			})),
		purchases: await normalized.presentCreditBook(book, statement.id),
		totalAmount: Number(statement.totalAmount) + statement.chargesAmount,
	};
}

let comparisons = 0;
let multiPage = 0;
test("statement pages are identical to the full-book path, across filters, sizes and cursors", async () => {
	for (const cardId of cards)
		for (const isPaid of [undefined, true, false])
			for (const limit of [1, 2, 5, undefined]) {
				let cursor: string | undefined;
				for (let page = 0; page < 20; page++) {
					const query = { cursor, isPaid, limit };
					const expected = await referencePage(cardId, query);
					const actual = await reads.readStatementPage(userId, cardId, query);
					expect(stable(actual)).toBe(stable(expected));
					comparisons++;
					if (page === 0 && actual.hasMore) multiPage++;
					cursor = actual.nextCursor ?? undefined;
					if (!cursor) break;
				}
			}
});

test("the page comparison covered many cursors", () => {
	console.log(`page comparisons: ${comparisons}, multi-page: ${multiPage}`);
	expect(comparisons).toBeGreaterThan(50);
	expect(multiPage).toBeGreaterThan(5);
});
test("statement details are identical for every listed statement, including payments and refunds", async () => {
	for (const cardId of cards) {
		const { items } = await reads.readStatementPage(userId, cardId, { limit: 100 });
		expect(items.length).toBeGreaterThan(5);
		for (const item of items)
			expect(stable(await reads.readStatementDetail(userId, cardId, item.id))).toBe(
				stable(await referenceDetail(cardId, item.id)),
			);
		expect(items.some(item => item.paidAmount > 0)).toBe(true);
	}
});

test("a missing statement or another owner's card is rejected", async () => {
	await expect(reads.readStatementDetail(userId, cards[0], "missing")).rejects.toThrow(
		"Fatura não encontrada",
	);
	await expect(reads.readStatementPage("someone-else", cards[0], {})).rejects.toThrow(
		"Cartão não encontrado",
	);
});

test("statement reads use fewer SQL round trips than the full-book path", async () => {
	const count = async (run: () => Promise<unknown>) =>
		withQueryMetrics(async () => {
			await run();
			return getQueryMetrics()!.businessQueryCount;
		});
	for (const cardId of cards) {
		const before = await count(() => referencePage(cardId, { limit: 5 }));
		const after = await count(() => reads.readStatementPage(userId, cardId, { limit: 5 }));
		expect(after).toBeLessThan(before);
	}
});
