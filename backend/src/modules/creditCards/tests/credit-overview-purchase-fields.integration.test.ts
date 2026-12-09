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
	creditOverviewChargeJson,
	creditOverviewPurchaseJson,
	creditOverviewRefundJson,
	type CreditOverviewRow,
	creditOverviewSqlFor,
	replayOverviewStatements,
} from "../application/credit-overview";
import { seedCreditOverviewUser } from "./credit-overview-seed";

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

beforeAll(async () => {
	client = new Client({ connectionString: url });
	await client.connect();
	await installContractFixture(client, contract);
	// Random identifiers deliberately reference rows that do not exist (recurrences, settled purchases).
	await client.query("SET session_replication_role = replica");
	for (const seedNumber of seeds) await seedCreditOverviewUser(client, `user-${seedNumber}`, seedNumber);
	await client.query("ANALYZE");
});
afterAll(async () => {
	await client?.end();
	await closeDatabase();
});

const overviewSql = (userId: string) => creditOverviewSqlFor(ownView(userId));
const overviewValues = (userId: string) => [...scopeValues(ownView(userId))];
const legacySqlFor = (userId: string) =>
	overviewSql(userId)
		.replace(creditOverviewPurchaseJson, "to_jsonb(purchase)")
		.replace(
			creditOverviewRefundJson,
			`to_jsonb(refund) || jsonb_build_object('creditCardId', purchase."creditCardId")`,
		)
		.replace(
			creditOverviewChargeJson,
			`to_jsonb(charge) || jsonb_build_object('creditCardId', statement."creditCardId")`,
		);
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

test("replacing to_jsonb(purchase/refund/charge) by explicit columns keeps every replay byte-identical", async () => {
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

test("refund and charge columns omitted from the payload are never read by the replay", async () => {
	const unreadRefund = ["currency"];
	const unreadCharge = ["currency", "createdAt", "updatedAt"];
	let refunds = 0;
	let charges = 0;
	for (const seedNumber of seeds) {
		const userId = `user-${seedNumber}`;
		const rows = await queryRaw<CreditOverviewRow>(legacySqlFor(userId), overviewValues(userId));
		const stripped = rows.map(row => {
			const unread = row.kind === "refund" ? unreadRefund : row.kind === "charge" ? unreadCharge : null;
			if (!unread) return row;
			if (row.kind === "refund") refunds += 1;
			else charges += 1;
			return {
				...row,
				data: Object.fromEntries(Object.entries(row.data).filter(([key]) => !unread.includes(key))),
			};
		});
		for (const [asOf, through] of dates)
			expect(sha(replay(userId, stripped, asOf, through))).toBe(
				sha(replay(userId, rows, asOf, through)),
			);
	}
	expect(refunds).toBeGreaterThan(0);
	expect(charges).toBeGreaterThan(0);
});

test("the explicit refund and charge payloads carry exactly the consumed keys of the full rows", async () => {
	for (const seedNumber of seeds) {
		const userId = `user-${seedNumber}`;
		const oldRows = await queryRaw<CreditOverviewRow>(legacySqlFor(userId), overviewValues(userId));
		const newRows = await queryRaw<CreditOverviewRow>(overviewSql(userId), overviewValues(userId));
		for (const kind of ["refund", "charge"]) {
			const before = oldRows.filter(row => row.kind === kind).map(row => row.data);
			const after = newRows.filter(row => row.kind === kind).map(row => row.data);
			const byId = (rows: Record<string, unknown>[]) => new Map(rows.map(row => [String(row.id), row]));
			const old = byId(before);
			expect(after.length).toBe(before.length);
			for (const row of after)
				for (const [key, value] of Object.entries(row))
					expect(old.get(String(row.id))?.[key]).toEqual(value);
		}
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
