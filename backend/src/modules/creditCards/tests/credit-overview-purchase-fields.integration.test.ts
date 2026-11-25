import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "sql";
import { ownView } from "~/modules/auth/view-context";
import { scopeValues } from "~/modules/sharing/application/shared-scope";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import {
	type CreditOverviewCard,
	creditOverviewPurchaseJson,
	type CreditOverviewRow,
	creditOverviewSqlFor,
	replayOverviewStatements,
} from "../application/credit-overview";

const url = requireFixtureUrl("DATABASE_TEST_URL");
let client: Client;
const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
// Columns of CreditPurchaseRecord that the finance replay never reads (audited by removal below).
const unreadColumns = [
	"exchangeRate",
	"fees",
	"originalAmount",
	"storeName",
	"time",
	"updatedAt",
	"userId",
	"currency",
];

function random(seed: number) {
	let state = seed * 2654435761;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
const month = (index: number) => {
	const year = 2025 + Math.floor((10 + index) / 12);
	return { month: ((10 + index) % 12) + 1, year };
};
const day = (year: number, monthNumber: number, value: number) =>
	`${year}-${String(monthNumber).padStart(2, "0")}-${String(value).padStart(2, "0")}`;

async function seed(userId: string, seedNumber: number) {
	const rand = random(seedNumber);
	const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
	const pick = <T>(items: T[]) => items[int(0, items.length - 1)]!;
	const maybe = (probability: number) => rand() < probability;
	const id = (kind: string, ...parts: unknown[]) => [kind, seedNumber, ...parts].join("-");
	const insert = async (table: string, row: Record<string, unknown>) => {
		const keys = Object.keys(row);
		await client.query(
			`INSERT INTO "${table}" (${keys.map(key => `"${key}"`).join(",")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")})`,
			keys.map(key => {
				const value = row[key];
				return value !== null && typeof value === "object" ? JSON.stringify(value) : value;
			}),
		);
	};
	await client.query(`INSERT INTO "user" (id,email,name) VALUES ($1,$2,'U')`, [
		userId,
		`${userId}@t.invalid`,
	]);
	const institutionId = id("inst");
	await insert("FinancialInstitution", {
		creditInstallmentRemainderOnFirst: maybe(0.5),
		creditRefundPolicy: pick(["KEEP_INSTALLMENTS", "CANCEL_FUTURE_INSTALLMENTS", null]),
		creditStatementClosingInclusive: maybe(0.5),
		id: institutionId,
		name: `Bank ${seedNumber}`,
		normalizedName: `bank ${seedNumber}`,
	});
	const accountIds: string[] = [];
	for (let c = 0; c < int(1, 3); c++) {
		const accountId = id("acc", c);
		const cardId = id("card", c);
		accountIds.push(accountId);
		const currency = pick(["BRL", "BRL", "USD"]);
		const statementDay = int(1, 28);
		const dueDay = int(1, 28);
		await insert("FinancialAccount", {
			id: accountId,
			institutionId: maybe(0.7) ? institutionId : null,
			name: `Card ${c}`,
			type: "CREDIT_CARD",
			userId,
		});
		await insert("CreditCard", {
			creditLimit: 5000,
			currency,
			dueDay,
			financialAccountId: accountId,
			id: cardId,
			statementDay,
			workingDueDate: maybe(0.3),
		});
		const statements: string[] = [];
		for (let m = 0; m < 24; m++) {
			const { month: mm, year } = month(m);
			const statementId = id("st", c, m);
			statements.push(statementId);
			const dueMonth = dueDay > statementDay ? { month: mm, year } : month(m + 1);
			await insert("CreditCardStatement", {
				creditCardId: cardId,
				dueDate: day(dueMonth.year, dueMonth.month, dueDay),
				id: statementId,
				isFullySynced: maybe(0.1),
				isPaid: maybe(0.3),
				manualTotalAmount: maybe(0.1) ? int(0, 90000) / 100 : null,
				paidAmount: maybe(0.3) ? int(0, 50000) / 100 : 0,
				statementDate: day(year, mm, statementDay),
				totalAmount: int(0, 90000) / 100,
			});
		}
		const purchaseCount = int(5, 14);
		const purchaseIds: string[] = [];
		for (let p = 0; p < purchaseCount; p++) {
			const purchaseId = id("pu", c, p);
			purchaseIds.push(purchaseId);
			const start = int(0, 14);
			const count = pick([1, 1, 2, 3, 6, 12]);
			const totalCents = int(1000, 300000);
			const { month: pm, year: py } = month(start);
			const imported = maybe(0.2);
			await insert("CreditPurchaseRecord", {
				bookingCurrency: currency,
				cashbackAccountId: maybe(0.3) ? pick(accountIds) : null,
				cashbackAmount: maybe(0.3) ? int(1, 900) / 100 : null,
				cashbackCurrency: maybe(0.15) ? pick(["BRL", "USD"]) : null,
				cashbackYieldPeriod: maybe(0.2) ? pick(["MONTHLY", "YEARLY"]) : null,
				cashbackYieldReferencePercentage: maybe(0.2) ? int(1, 120) : null,
				cashbackYieldReferenceRate: maybe(0.2) ? int(1, 15) : null,
				creditCardId: cardId,
				currency,
				description: pick([
					`Compra ${p}`,
					"Juros rotativo",
					"IOF do parcelamento",
					"Parcelamento - Fatura",
					"Saldo anterior",
					"Multa",
				]),
				exchangeRate: maybe(0.2) ? 5.1 : null,
				externalId: imported ? id("ext", c, p) : null,
				feeAmount: maybe(0.4) ? int(1, 5000) / 100 : null,
				feeDescription: maybe(0.4) ? pick(["IOF do parcelamento", "Taxa", null]) : null,
				fees: maybe(0.3) ? [{ amount: 1, name: "x", type: "FIXED" }] : [],
				id: purchaseId,
				originalAmount: maybe(0.2) ? 12.5 : null,
				purchaseDate: day(py, pm, int(1, 28)),
				recurrenceId: maybe(0.15) ? id("rec", p) : null,
				recurrenceOccurrenceDate: maybe(0.15) ? day(py, pm, int(1, 28)) : null,
				refinancingFeeAmount: maybe(0.3) ? int(1, 8000) / 100 : null,
				storeName: maybe(0.7) ? `Store ${p}` : null,
				time: maybe(0.5) ? "12:30:00" : null,
				totalAmount: totalCents / 100,
				userId,
			});
			let remaining = totalCents;
			for (let n = 1; n <= count; n++) {
				const cents = n === count ? remaining : Math.floor(totalCents / count);
				remaining -= cents;
				const statementIndex = Math.min(23, start + n - 1);
				const { month: im, year: iy } = month(statementIndex);
				await insert("CreditInstallmentPlan", {
					amount: cents / 100,
					dueDate: maybe(0.5) ? day(iy, im, dueDay) : null,
					hasImportedAmount: imported && maybe(0.6),
					number: n,
					purchaseId,
					statementDate: maybe(0.5) ? day(iy, im, statementDay) : null,
				});
				if (maybe(0.7))
					await insert("CreditInstallmentRecord", {
						amount: cents / 100,
						hasImportedAmount: imported && maybe(0.6),
						id: id("in", c, p, n),
						isSettled: false,
						number: n,
						occurrenceDate: day(iy, im, int(1, 28)),
						purchaseId,
						settledByPurchaseId: maybe(0.1) ? pick(purchaseIds) : null,
						statementId: statements[statementIndex],
					});
			}
			if (maybe(0.3)) {
				const statementIndex = Math.min(23, start + int(1, 3));
				const { month: rm, year: ry } = month(statementIndex);
				const cancels = maybe(0.3);
				await insert("CreditRefundRecord", {
					amount: (cancels ? totalCents : int(100, totalCents)) / 100,
					canceledInstallmentNumbers: cancels ? [count] : null,
					cancellationEligible: maybe(0.5),
					creditDate: day(ry, rm, int(1, 28)),
					deletedAt: maybe(0.1) ? "2026-02-01T00:00:00Z" : null,
					externalId: maybe(0.2) ? id("rext", c, p) : null,
					id: id("rf", c, p),
					policy: pick(["KEEP_INSTALLMENTS", "CANCEL_FUTURE_INSTALLMENTS"]),
					purchaseId,
					statementId: statements[statementIndex],
					time: maybe(0.5) ? "10:00:00" : null,
				});
			}
		}
		for (let k = 0; k < int(0, 4); k++) {
			const statementIndex = int(0, 23);
			const { month: cm, year: cy } = month(statementIndex);
			await insert("CreditStatementCharge", {
				amount: int(100, 20000) / 100,
				chargeDate: day(cy, cm, int(1, 28)),
				description: pick(["Juros", "Multa", "IOF"]),
				externalId: maybe(0.3) ? id("cext", c, k) : null,
				id: id("ch", c, k),
				isSettled: maybe(0.2),
				settledByPurchaseId: maybe(0.2) ? pick(purchaseIds) : null,
				statementId: statements[statementIndex],
				time: maybe(0.5) ? "09:00:00" : null,
			});
		}
		for (let k = 0; k < int(0, 5); k++) {
			const { month: tm, year: ty } = month(int(0, 20));
			await insert("Transaction", {
				amount: int(100, 100000) / 100,
				bookingCurrency: currency,
				conversionSource: pick(["DAILY", "POINTS"]),
				date: day(ty, tm, int(1, 28)),
				id: id("tx", c, k),
				paymentAmount: maybe(0.3) ? int(100, 90000) / 100 : null,
				paymentCreditCardId: cardId,
				type: "EXPENSE",
				userId,
			});
		}
	}
}

beforeAll(async () => {
	client = new Client({ connectionString: url });
	await client.connect();
	await installContractFixture(client, contract);
	// Random identifiers deliberately reference rows that do not exist (recurrences, settled purchases).
	await client.query("SET session_replication_role = replica");
	for (const seedNumber of seeds) await seed(`user-${seedNumber}`, seedNumber);
	await client.query("ANALYZE");
});
afterAll(async () => {
	await client?.end();
	await closeDatabase();
});

const overviewSql = (userId: string) => creditOverviewSqlFor(ownView(userId));
const overviewValues = (userId: string) => [...scopeValues(ownView(userId))];
const legacySqlFor = (userId: string) =>
	overviewSql(userId).replace(creditOverviewPurchaseJson, "to_jsonb(purchase)");
const replay = (userId: string, rows: CreditOverviewRow[], asOf: string, through = asOf) =>
	replayOverviewStatements(
		userId,
		rows.filter(row => row.kind === "card").map(row => row.data) as unknown as CreditOverviewCard[],
		rows,
		asOf,
		[],
		through,
	);
const sha = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const dates = [
	["2026-03-15", "2026-03-15"],
	["2026-06-10", "2026-06-10"],
	["2026-10-04", "2026-10-04"],
	["2026-10-04", "2027-04-04"],
];

test("replacing to_jsonb(purchase) by explicit columns keeps every replay byte-identical", async () => {
	expect(legacySqlFor("user-1")).not.toBe(overviewSql("user-1"));
	let compared = 0;
	for (const seedNumber of seeds) {
		const userId = `user-${seedNumber}`;
		const oldRows = await queryRaw<CreditOverviewRow>(legacySqlFor(userId), overviewValues(userId));
		const newRows = await queryRaw<CreditOverviewRow>(overviewSql(userId), overviewValues(userId));
		expect(newRows.length).toBe(oldRows.length);
		expect(oldRows.some(row => row.kind === "purchase")).toBe(true);
		for (const [asOf, through] of dates) {
			const before = replay(userId, oldRows, asOf, through);
			const after = replay(userId, newRows, asOf, through);
			expect(sha(after)).toBe(sha(before));
			expect(after).toEqual(before);
			compared += before.length;
		}
	}
	expect(compared).toBeGreaterThan(200);
});

test("columns omitted from the purchase payload are never read by the replay", async () => {
	for (const seedNumber of [1, 2, 3, 4]) {
		const userId = `user-${seedNumber}`;
		const rows = await queryRaw<CreditOverviewRow>(legacySqlFor(userId), overviewValues(userId));
		const stripped = rows.map(row =>
			row.kind === "purchase"
				? {
						...row,
						data: Object.fromEntries(
							Object.entries(row.data).filter(([key]) => !unreadColumns.includes(key)),
						),
					}
				: row,
		);
		for (const [asOf, through] of dates)
			expect(sha(replay(userId, stripped, asOf, through))).toBe(
				sha(replay(userId, rows, asOf, through)),
			);
	}
});

test("control: removing a column the replay does read changes the output", async () => {
	const changed: string[] = [];
	const columns = [
		"totalAmount",
		"purchaseDate",
		"description",
		"feeDescription",
		"feeAmount",
		"refinancingFeeAmount",
		"externalId",
		"createdAt",
		"bookingCurrency",
		"cashbackAmount",
	];
	for (const column of columns) {
		let differs = false;
		for (const seedNumber of seeds) {
			const userId = `user-${seedNumber}`;
			const rows = await queryRaw<CreditOverviewRow>(legacySqlFor(userId), overviewValues(userId));
			const stripped = rows.map(row =>
				row.kind === "purchase" ? { ...row, data: { ...row.data, [column]: undefined } } : row,
			);
			try {
				differs ||=
					sha(replay(userId, stripped, "2026-10-04")) !== sha(replay(userId, rows, "2026-10-04"));
			} catch {
				differs = true;
			}
		}
		if (differs) changed.push(column);
	}
	expect(changed).toContain("totalAmount");
	expect(changed).toContain("purchaseDate");
});
