import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { listTransactionsPage } from "../application/list-transactions-page";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "stx-owner",
	viewer = "stx-viewer";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();
const shared: ViewContext = {
	actorId: viewer,
	includeShared: true,
	key: `view:${owner}`,
	ownerIds: [viewer, owner],
};

const ids = async (view: ViewContext) =>
	(await listTransactionsPage(view.actorId, { endDate: "2026-01-31", startDate: "2026-01-01" }, view)).days
		.flatMap(day => day.transactions)
		.map(item => item as { access: string; id: string; ownerId: string; originName: string | null })
		.sort((a, b) => a.id.localeCompare(b.id));

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	await installContractFixture(
		client,
		await Bun.file(
			new URL("../../../../../packages/sql/out/prisma/contract.json", import.meta.url),
		).json(),
	);
	for (const extension of ["pgcrypto", "pg_trgm", "unaccent"])
		await client.query(`CREATE EXTENSION IF NOT EXISTS ${extension} WITH SCHEMA public`);
	// The baseline migration (not the contract) creates the credit functions and views; reuse them verbatim, in file order.
	const baseline = await sql(
		"../../../../../packages/sql/migrations/app/20261103T0015_native_format_baseline/custom-objects.ts",
	);
	for (const [, statement] of baseline.matchAll(
		/`(CREATE (?:OR REPLACE FUNCTION public\.(?!zaimu_|cuid2)\w+|VIEW public\."\w+" AS)[\s\S]*?)`,\n\t\t"/g,
	))
		await client.query(statement!);
	await client.query(await sql("../../../../../packages/sql/scripts/account-transfer-guards.sql"));
	await client.query(
		await sql("../../../../../packages/sql/migrations/app/20261116T1910_data_sharing/sharing.sql"),
	);
	await client.end();
	for (const id of [owner, viewer])
		await queryRaw(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
			[id, `${id}@example.test`],
		);
	await queryRaw(
		`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('stx-shared',$1,'Compartilhada','CHECKING'),('stx-private',$1,'Privada','CHECKING'),('stx-mine',$2,'Minha','CHECKING')`,
		[owner, viewer],
	);
	await queryRaw(
		`INSERT INTO "Transaction" ("id","userId","amount","date","type","originFinancialAccountId") VALUES ('stx-t-shared',$1,5,'2026-01-10','EXPENSE','stx-shared'),('stx-t-private',$1,6,'2026-01-11','EXPENSE','stx-private'),('stx-t-mine',$2,7,'2026-01-12','EXPENSE','stx-mine')`,
		[owner, viewer],
	);
	await queryRaw(
		`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('stx-share',$1,$2,'ACCEPTED')`,
		[owner, viewer],
	);
	await queryRaw(
		`INSERT INTO "DataShareRule" ("id","shareId","scope","permission","entityType","entityId") VALUES ('stx-rule','stx-share','ENTITY','EDIT','FINANCIAL_ACCOUNT','stx-shared')`,
	);
});
afterAll(() => closeDatabase());

describe("shared transactions list", () => {
	test("own view is unchanged", async () => {
		const items = await ids(ownView(viewer));
		expect(items.map(item => [item.id, item.ownerId, item.access])).toEqual([
			["stx-t-mine", viewer, "OWNER"],
		]);
	});

	test("shared view adds shared rows with owner and access", async () => {
		const items = await ids(shared);
		expect(items.map(item => [item.id, item.ownerId, item.access])).toEqual([
			["stx-t-mine", viewer, "OWNER"],
			["stx-t-shared", owner, "EDIT"],
		]);
		expect(items.find(item => item.id === "stx-t-shared")?.originName).toBe("Compartilhada");
	});

	test("revoked share is excluded", async () => {
		await queryRaw(`UPDATE "DataShare" SET "status"='REVOKED' WHERE "id"='stx-share'`);
		expect((await ids(shared)).map(item => item.id)).toEqual(["stx-t-mine"]);
	});
});
