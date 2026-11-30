import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "sql";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_TEST_URL");
mock.module("~/modules/auth", () => ({ requireUserId: async () => "notified" }));
mock.module("~/modules/auth/session", () => ({ requireUserId: async () => "notified" }));

const { InstitutionsController } = await import("../infra/elysia/InstitutionsController");
const { GlobalPlugin } = await import("~/shared/infra/elysia/global");
const app = new Elysia().use(GlobalPlugin).use(InstitutionsController);
const call = (method: string, path: string) =>
	app.handle(new Request(`http://localhost/financial-institutions${path}`, { method }));

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await installContractFixture(client, contract);
	} finally {
		await client.end();
	}
	await queryRaw(
		`INSERT INTO "user" (id,email,name) VALUES ('notified','notified@test.invalid','Notified')`,
	);
});
afterAll(closeDatabase);

test("the list mixes review, sharing and transfer notifications without failing", async () => {
	const rows: [string, string, Record<string, unknown>][] = [
		["n-review", "INSTITUTION_REVIEW", { proposalId: "p1" }],
		["n-share", "DATA_SHARE", { event: "PENDING", shareId: "s1" }],
		["n-transfer", "ACCOUNT_TRANSFER", { status: "PENDING", transferId: "t1" }],
		["n-unknown", "SOMETHING_NEW", {}],
	];
	for (const [id, type, payload] of rows)
		await queryRaw(
			`INSERT INTO "AppNotification" ("id","userId","type","payload") VALUES ($1,'notified',$2,$3::json)`,
			[id, type, JSON.stringify(payload)],
		);
	const response = await call("GET", "/notifications");
	expect(response.status).toBe(200);
	const body = (await response.json()) as Array<{
		id: string;
		payload: Record<string, unknown>;
		type: string;
	}>;
	expect(body.map(item => item.id).sort()).toEqual(["n-review", "n-share", "n-transfer", "n-unknown"]);
	expect(body.find(item => item.id === "n-transfer")?.payload.transferId).toBe("t1");
	expect(body.find(item => item.id === "n-share")?.payload.shareId).toBe("s1");
});
