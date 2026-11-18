import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "sql";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_TEST_URL");
const owner = "aw-owner",
	editor = "aw-editor",
	reader = "aw-reader",
	stranger = "aw-stranger";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();
let currentUser = editor;
// Override only what the test controls; partial module mocks would drop exports the controllers need.
const realAuth = await import("~/modules/auth");
const realSession = await import("~/modules/auth/session");
const realRateJobs = await import("~/modules/reference-rates/application/reference-rate-jobs");
mock.module("~/modules/auth", () => ({ ...realAuth, requireUserId: async () => currentUser }));
mock.module("~/modules/auth/session", () => ({ ...realSession, requireUserId: async () => currentUser }));
mock.module("~/modules/reference-rates/application/reference-rate-jobs", () => ({
	...realRateJobs,
	enqueueAccountYieldRecalculation: async () => undefined,
}));

const { AccountsController } = await import("../infra/elysia/AccountsController");
const { BalanceAdjustmentsController } = await import("../infra/elysia/BalanceAdjustmentsController");
const { FinancialAccountYieldsController } = await import("../infra/elysia/FinancialAccountYieldsController");
const { resolveCreateOwner } = await import("~/modules/auth/ownership");
const { GlobalPlugin } = await import("~/shared/infra/elysia/global");
const app = new Elysia()
	.use(GlobalPlugin)
	.use(AccountsController)
	.use(BalanceAdjustmentsController)
	.use(FinancialAccountYieldsController);
const call = (method: string, path: string, body?: unknown) =>
	app.handle(
		new Request(`http://localhost${path}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: { "content-type": "application/json" },
			method,
		}),
	);

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await installContractFixture(client, contract);
		await client.query(await sql("../../../../../packages/sql/scripts/account-transfer-guards.sql"));
		await client.query(
			await sql("../../../../../packages/sql/migrations/app/20261118T2010_data_sharing/sharing.sql"),
		);
		await client.query(
			`INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('BRL','FIAT','Brazilian real',2) ON CONFLICT DO NOTHING`,
		);
		for (const id of [owner, editor, reader, stranger])
			await client.query(
				`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
				[id, `${id}@example.test`],
			);
		await client.query(
			`INSERT INTO "FinancialAccount" ("id","userId","name","type","yieldCurrency") VALUES ('aw-shared',$1,'Compartilhada','CHECKING','BRL'),('aw-private',$1,'Privada','CHECKING','BRL'),('aw-delete',$1,'Descartável','CHECKING','BRL'),('aw-mine',$2,'Minha','CHECKING','BRL')`,
			[owner, editor],
		);
		await client.query(
			`INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('aw-shared','BRL',0),('aw-private','BRL',0),('aw-delete','BRL',0),('aw-mine','BRL',0)`,
		);
		await client.query(
			`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('aw-share-edit',$1,$2,'ACCEPTED'),('aw-share-view',$1,$3,'ACCEPTED')`,
			[owner, editor, reader],
		);
		await client.query(
			`INSERT INTO "DataShareRule" ("id","shareId","scope","entityType","entityId","permission") VALUES ('aw-rule-edit','aw-share-edit','ENTITY','FINANCIAL_ACCOUNT','aw-shared','EDIT'),('aw-rule-edit-delete','aw-share-edit','ENTITY','FINANCIAL_ACCOUNT','aw-delete','EDIT'),('aw-rule-view','aw-share-view','ENTITY','FINANCIAL_ACCOUNT','aw-shared','VIEW')`,
		);
	} finally {
		await client.end();
	}
});
afterAll(() => closeDatabase());

describe("shared account writes", () => {
	test("EDIT recipient adjusts, updates and deletes a balance for the owner", async () => {
		currentUser = editor;
		const created = await call("POST", "/balance-adjustments", {
			assetCode: "BRL",
			balance: "10",
			date: "2026-01-10",
			financialAccountId: "aw-shared",
		});
		expect(created.status).toBe(200);
		const { id } = (await created.json()) as { id: string };
		const [row] = await queryRaw<{ userId: string }>(
			`SELECT "userId" FROM "BalanceAdjustment" WHERE id=$1`,
			[id],
		);
		expect(row?.userId).toBe(owner);

		const patched = await call("PATCH", `/balance-adjustments/${id}`, {
			assetCode: "BRL",
			balance: "25",
			date: "2026-01-10",
			financialAccountId: "aw-shared",
		});
		expect(patched.status).toBe(200);
		expect((await call("DELETE", `/balance-adjustments/${id}`)).status).toBe(200);
		expect(await queryRaw(`SELECT 1 FROM "BalanceAdjustment" WHERE id=$1`, [id])).toHaveLength(0);
	});

	test("EDIT recipient registers and removes a manual yield for the owner", async () => {
		currentUser = editor;
		const created = await call("POST", "/financial-account-yields", {
			amount: 1.5,
			date: "2026-01-11",
			financialAccountId: "aw-shared",
			kind: "MANUAL",
		});
		expect(created.status).toBe(200);
		const { id } = (await created.json()) as { id: string };
		expect((await call("PATCH", `/financial-account-yields/${id}`, { amount: 2 })).status).toBe(200);
		expect((await call("DELETE", `/financial-account-yields/${id}`)).status).toBe(200);
	});

	test("VIEW recipient cannot write", async () => {
		currentUser = reader;
		const adjustment = await call("POST", "/balance-adjustments", {
			assetCode: "BRL",
			balance: "1",
			date: "2026-01-12",
			financialAccountId: "aw-shared",
		});
		expect(adjustment.status).toBe(403);
		expect(
			(
				await call("POST", "/financial-account-yields", {
					amount: 1,
					date: "2026-01-12",
					financialAccountId: "aw-shared",
					kind: "MANUAL",
				})
			).status,
		).toBe(403);
		expect((await call("PATCH", "/financial-accounts/aw-shared", { name: "Renomeada" })).status).toBe(
			403,
		);
		expect((await call("DELETE", "/financial-accounts/aw-shared")).status).toBe(403);
	});

	test("accounts outside the rule stay unreachable", async () => {
		currentUser = editor;
		expect(
			(
				await call("POST", "/financial-account-yields", {
					amount: 1,
					date: "2026-01-12",
					financialAccountId: "aw-private",
					kind: "MANUAL",
				})
			).status,
		).toBe(404);
		expect((await call("PATCH", "/financial-accounts/aw-private", { name: "X" })).status).toBe(404);
		expect((await call("DELETE", "/financial-accounts/aw-private")).status).toBe(404);
		currentUser = stranger;
		expect((await call("DELETE", "/financial-accounts/aw-shared")).status).toBe(404);
	});

	test("EDIT recipient renames and deletes a shared account", async () => {
		currentUser = editor;
		expect((await call("PATCH", "/financial-accounts/aw-delete", { name: "Renomeada" })).status).toBe(
			200,
		);
		const [renamed] = await queryRaw<{ name: string; userId: string }>(
			`SELECT "name","userId" FROM "FinancialAccount" WHERE id='aw-delete'`,
		);
		expect(renamed).toEqual({ name: "Renomeada", userId: owner });
		expect((await call("DELETE", "/financial-accounts/aw-delete")).status).toBe(200);
		expect(await queryRaw(`SELECT 1 FROM "FinancialAccount" WHERE id='aw-delete'`)).toHaveLength(0);
	});

	test("own accounts keep working without a share", async () => {
		currentUser = editor;
		expect((await call("PATCH", "/financial-accounts/aw-mine", { name: "Renomeada" })).status).toBe(200);
		expect(
			(
				await call("POST", "/balance-adjustments", {
					assetCode: "BRL",
					balance: "3",
					date: "2026-01-13",
					financialAccountId: "aw-mine",
				})
			).status,
		).toBe(200);
		const [row] = await queryRaw<{ userId: string }>(
			`SELECT "userId" FROM "BalanceAdjustment" WHERE "financialAccountId"='aw-mine'`,
		);
		expect(row?.userId).toBe(editor);
	});

	test("new accounts are created for the requested owner only with an accepted share", async () => {
		expect(await resolveCreateOwner(editor)).toBe(editor);
		expect(await resolveCreateOwner(editor, { ownerId: editor })).toBe(editor);
		expect(await resolveCreateOwner(editor, { ownerId: owner })).toBe(owner);
		await expect(resolveCreateOwner(stranger, { ownerId: owner })).rejects.toMatchObject({
			statusCode: 404,
		});
	});
});
