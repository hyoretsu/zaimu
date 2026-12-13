import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { Client } from "pg";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_TEST_URL");
const user = "tir-user";
const review = "account:tir-account";
// Override only what the test controls; partial module mocks would drop exports the controllers need.
const realAuth = await import("~/modules/auth");
const realSession = await import("~/modules/auth/session");
const realRateJobs = await import("~/modules/reference-rates/application/reference-rate-jobs");
mock.module("~/modules/auth", () => ({ ...realAuth, requireUserId: async () => user }));
mock.module("~/modules/auth/session", () => ({ ...realSession, requireUserId: async () => user }));
mock.module("~/modules/reference-rates/application/reference-rate-jobs", () => ({
	...realRateJobs,
	enqueueAccountsYieldRecalculations: async () => undefined,
}));

const { TransactionImportsController } = await import("../infra/elysia/TransactionImportsController");
const { GlobalPlugin } = await import("~/shared/infra/elysia/global");
const app = new Elysia().use(GlobalPlugin).use(TransactionImportsController);
const call = async (method: string, path: string, body?: unknown): Promise<ReviewResponse> => {
	const response = await app.handle(
		new Request(`http://localhost/transaction-imports/${path}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: { "content-type": "application/json" },
			method,
		}),
	);
	if (response.status !== 200)
		throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
	return response.json() as Promise<ReviewResponse>;
};
interface ReviewItem {
	amount: number;
	date: string;
	duplicates: unknown[];
	id: string;
}
/** Union of the fields the review responses under test carry. */
interface ReviewResponse {
	approvedItemIds: string[];
	created: number;
	finished: boolean;
	items: ReviewItem[];
}
const ids = (items: ReviewItem[]) => items.map(item => item.id);

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await client.query(
			`INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('BRL','FIAT','Brazilian real',2) ON CONFLICT DO NOTHING`,
		);
		await client.query(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,'tir@example.test',true,now(),now())`,
			[user],
		);
		await client.query(
			`INSERT INTO "FinancialAccount" ("id","userId","name","type","yieldCurrency") VALUES ('tir-account',$1,'Conta','CHECKING','BRL')`,
			[user],
		);
		await client.query(
			`INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('tir-account','BRL',0)`,
		);
		await client.query(
			`INSERT INTO "TransactionImport" ("id","userId","financialAccountId","provider","fileName") VALUES ('tir-import',$1,'tir-account','INTER','extrato.csv')`,
			[user],
		);
		await client.query(
			`INSERT INTO "TransactionImportItem" ("id","transactionImportId","externalId","amount","date","description","type","originFinancialAccountId") VALUES
			 ('tir-a','tir-import','ext-a',50,'2026-03-10','Mercado','EXPENSE','tir-account'),
			 ('tir-b','tir-import','ext-b',50,'2026-03-10','Mercado','EXPENSE','tir-account'),
			 ('tir-c','tir-import','ext-c',20,'2026-03-12','Padaria','EXPENSE','tir-account'),
			 ('tir-d','tir-import','ext-d',30,'2026-03-01','Farmácia','EXPENSE','tir-account')`,
		);
	} finally {
		await client.end();
	}
});
afterAll(async () => {
	await (await import("~/shared/infra/sql")).closeDatabase();
});

describe("transaction import review item responses", () => {
	test("an edit returns only the rows it can change, with their duplicates recomputed", async () => {
		const before = await call("GET", review);
		expect(before.items.find(item => item.id === "tir-b")!.duplicates).toHaveLength(1);
		const { items } = await call("PATCH", `${review}/items/tir-a`, { amount: 51 });
		expect(ids(items).sort()).toEqual(["tir-a", "tir-b"]);
		expect(items.find(item => item.id === "tir-a")!.amount).toBe(51);
		expect(items.find(item => item.id === "tir-b")!.duplicates).toHaveLength(0);
	});

	test("a date edit also returns the rows of the new day, in review order", async () => {
		const { items } = await call("PATCH", `${review}/items/tir-c`, { date: "2026-03-01" });
		expect(new Set(ids(items))).toEqual(new Set(["tir-c", "tir-d"]));
		expect(items.find(item => item.id === "tir-c")!.date.slice(0, 10)).toBe("2026-03-01");
	});

	test("approvals return the approved item ids", async () => {
		const day = await call("POST", `${review}/days/2026-03-01/approve`);
		expect(day.created).toBe(2);
		expect(day.finished).toBe(false);
		expect([...day.approvedItemIds].sort()).toEqual(["tir-c", "tir-d"]);
		const single = await call("POST", `${review}/items/tir-a/approve`, {});
		expect(single as unknown).toEqual({ approvedItemIds: ["tir-a"], created: 1, finished: false });
		const client = new Client({ connectionString: url });
		await client.connect();
		try {
			const remaining = await client.query(`SELECT "id" FROM "TransactionImportItem" ORDER BY "id"`);
			expect(remaining.rows.map(row => row.id)).toEqual(["tir-b"]);
		} finally {
			await client.end();
		}
	});
});
