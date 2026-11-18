import { describe, expect, test } from "bun:test";
import { Client } from "pg";
import { requireFixtureUrl } from "../../../scripts/testing/fixture";
import { installContractFixture } from "./contract-fixture";

const url = requireFixtureUrl("DATABASE_TEST_URL");
const read = (path: string) => Bun.file(new URL(path, import.meta.url)).text();

async function fixture(run: (client: Client) => Promise<void>) {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await client.query("BEGIN");
		await installContractFixture(
			client,
			await Bun.file(new URL("../out/prisma/contract.json", import.meta.url)).json(),
		);
		await client.query(await read("../scripts/account-transfer-guards.sql"));
		await client.query(await read("../migrations/app/20261118T2010_data_sharing/sharing.sql"));
		await client.query(`
INSERT INTO "user" ("id","email","name") VALUES ('owner','owner@example.test','Owner'),('viewer','viewer@example.test','Viewer'),('stranger','stranger@example.test','Stranger');
INSERT INTO "FinancialInstitution" ("id","name","normalizedName") VALUES ('bank','Bank','bank');
INSERT INTO "FinancialAccount" ("id","userId","name","type","institutionId") VALUES
 ('checking','owner','Checking','CHECKING','bank'),('savings','owner','Savings','SAVINGS',NULL),('mine','viewer','Mine','CHECKING',NULL);
INSERT INTO "Category" ("id","userId","name") VALUES ('food','owner','Food'),('restaurants','owner','Restaurants');
UPDATE "Category" SET "parentId"='food' WHERE "id"='restaurants';
INSERT INTO "Transaction" ("id","userId","amount","date","type","originFinancialAccountId") VALUES ('lunch','owner',10,'2026-01-01','EXPENSE','checking');
INSERT INTO "TagAssignment" ("id","categoryId","entityType","entityId") VALUES ('lunch-tag','restaurants','TRANSACTION','lunch');
INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('share','owner','viewer','ACCEPTED');
`);
		await run(client);
	} finally {
		await client.query("ROLLBACK");
		await client.end();
	}
}

const rule = (client: Client, id: string, columns: Record<string, string>) => {
	const keys = Object.keys(columns);
	return client.query(
		`INSERT INTO "DataShareRule" ("id","shareId",${keys.map(key => `"${key}"`).join(",")}) VALUES ($1,'share',${keys.map((_, index) => `$${index + 2}`).join(",")})`,
		[id, ...Object.values(columns)],
	);
};
const as = (client: Client, userId: string) =>
	client.query(`SELECT set_config('zaimu.request_user',$1,true)`, [userId]);
async function rejects(client: Client, sql: string) {
	await client.query("SAVEPOINT attempt");
	const error = await client.query(sql).then(
		() => undefined,
		(reason: Error) => reason,
	);
	await client.query("ROLLBACK TO SAVEPOINT attempt");
	return error?.message;
}
const accounts = async (client: Client, viewer = "viewer") =>
	(
		await client.query<{ accountId: string; canEdit: boolean }>(
			`SELECT "accountId","canEdit" FROM zaimu_shared_accounts($1) ORDER BY "accountId"`,
			[viewer],
		)
	).rows;

describe("data sharing scope and write barrier", () => {
	test("resolves visibility per rule and only accepted shares", () =>
		fixture(async client => {
			await rule(client, "type", {
				permission: "VIEW",
				resourceType: "CHECKING_ACCOUNTS",
				scope: "RESOURCE_TYPE",
			});
			await rule(client, "entity", {
				entityId: "savings",
				entityType: "FINANCIAL_ACCOUNT",
				permission: "EDIT",
				scope: "ENTITY",
			});
			expect(await accounts(client)).toEqual([
				{ accountId: "checking", canEdit: false },
				{ accountId: "savings", canEdit: true },
			]);
			expect(await accounts(client, "stranger")).toEqual([]);
			await client.query(`UPDATE "DataShare" SET "status"='REVOKED' WHERE "id"='share'`);
			expect(await accounts(client)).toEqual([]);
		}));

	test("shares transactions through tags including descendants", () =>
		fixture(async client => {
			await rule(client, "tag", { categoryId: "food", permission: "VIEW", scope: "TAG" });
			const access = await client.query(
				`SELECT zaimu_shared_access('viewer','Transaction',to_jsonb(t)) AS access FROM "Transaction" t WHERE t."id"='lunch'`,
			);
			expect(access.rows[0].access).toBe(false);
			expect((await accounts(client)).length).toBe(0);
		}));

	test("lets editors write and create inside EDIT rules only", () =>
		fixture(async client => {
			await rule(client, "type", {
				permission: "VIEW",
				resourceType: "CHECKING_ACCOUNTS",
				scope: "RESOURCE_TYPE",
			});
			await rule(client, "institution", {
				institutionId: "bank",
				permission: "VIEW",
				scope: "INSTITUTION",
			});
			await rule(client, "savings", {
				permission: "EDIT",
				resourceType: "SAVINGS",
				scope: "RESOURCE_TYPE",
			});
			await as(client, "viewer");
			expect(
				await rejects(
					client,
					`INSERT INTO "Transaction" ("id","userId","amount","date","type","originFinancialAccountId") VALUES ('x','owner',1,'2026-01-02','EXPENSE','checking')`,
				),
			).toBe("Financial ownership changed");
			await client.query(
				`INSERT INTO "Transaction" ("id","userId","amount","date","type","originFinancialAccountId") VALUES ('y','owner',1,'2026-01-02','EXPENSE','savings')`,
			);
			await client.query(`UPDATE "Transaction" SET "amount"=2 WHERE "id"='y'`);
			expect(
				await rejects(
					client,
					`UPDATE "Transaction" SET "originFinancialAccountId"='checking' WHERE "id"='y'`,
				),
			).toBe("Financial ownership changed");
			await client.query(
				`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('new-savings','owner','New','SAVINGS')`,
			);
			expect(
				await rejects(
					client,
					`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('new-checking','owner','New','CHECKING')`,
				),
			).toBe("Financial ownership changed");
			expect(
				await rejects(
					client,
					`INSERT INTO "Transaction" ("id","userId","amount","date","type","originFinancialAccountId","destinationFinancialAccountId") VALUES ('z','owner',1,'2026-01-02','TRANSFER','savings','mine')`,
				),
			).toBe("Cross-owner financial reference");
			await client.query(`DELETE FROM "Transaction" WHERE "id"='y'`);
			await as(client, "owner");
			await client.query(`UPDATE "DataShare" SET "status"='REVOKED' WHERE "id"='share'`);
			await as(client, "viewer");
			expect(
				await rejects(
					client,
					`INSERT INTO "Transaction" ("id","userId","amount","date","type","originFinancialAccountId") VALUES ('w','owner',1,'2026-01-02','EXPENSE','savings')`,
				),
			).toBe("Financial ownership changed");
		}));

	test("enforces one active share per pair and valid rule shapes", () =>
		fixture(async client => {
			expect(
				await rejects(
					client,
					`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('again','owner','viewer','PENDING')`,
				),
			).toContain("DataShare_active_pair_key");
			expect(
				await rejects(
					client,
					`INSERT INTO "DataShareRule" ("id","shareId","scope","permission") VALUES ('bad','share','TAG','VIEW')`,
				),
			).toContain("DataShareRule_scope_check");
		}));
});
