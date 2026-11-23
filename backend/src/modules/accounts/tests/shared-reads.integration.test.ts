import { afterAll, beforeAll, expect, test } from "bun:test";
import { Client } from "pg";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { scopeValues } from "~/modules/sharing/application/shared-scope";
import { listTagRows } from "~/modules/tags/infra/elysia/TagsController";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { scopedFinancialAccountContextSql } from "../application/financial-account-context-sql";
import { listFinancialAccountOptions } from "../application/list-financial-account-options";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "reads-owner";
const viewer = "reads-viewer";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();
const shared: ViewContext = {
	actorId: viewer,
	includeShared: true,
	key: `view:${owner}`,
	ownerIds: [viewer, owner],
};

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	await installContractFixture(
		client,
		await Bun.file(
			new URL("../../../../../packages/sql/out/prisma/contract.json", import.meta.url),
		).json(),
	);
	await client.query(await sql("../../../../../packages/sql/scripts/account-transfer-guards.sql"));
	await client.query(await sql("../../../../../packages/sql/scripts/data-sharing.sql"));
	await client.query("CREATE EXTENSION IF NOT EXISTS unaccent");
	await client.query(
		`CREATE OR REPLACE FUNCTION public.normalize_search(value TEXT) RETURNS TEXT LANGUAGE SQL IMMUTABLE PARALLEL SAFE
		 RETURN lower(public.unaccent('public.unaccent', coalesce(value, '')))`,
	);
	await client.end();
	for (const id of [owner, viewer])
		await queryRaw(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
			[id, `${id}@example.test`],
		);
	await queryRaw(
		`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('reads-own',$2,'Minha','CHECKING'),('reads-shared',$1,'Reserva','SAVINGS'),('reads-private',$1,'Privada','CHECKING')`,
		[owner, viewer],
	);
	await queryRaw(
		`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('reads-share',$1,$2,'ACCEPTED')`,
		[owner, viewer],
	);
	await queryRaw(
		`INSERT INTO "DataShareRule" ("id","shareId","scope","entityType","entityId","permission") VALUES ('reads-rule-account','reads-share','ENTITY','FINANCIAL_ACCOUNT','reads-shared','VIEW')`,
	);
	await queryRaw(
		`INSERT INTO "DataShareRule" ("id","shareId","scope","tag","permission") VALUES ('reads-rule-tag','reads-share','TAG','Tag compartilhada','EDIT')`,
	);
	// Assignments point at entities this fixture does not create, so skip the entity guards.
	const tagClient = new Client({ connectionString: url });
	await tagClient.connect();
	try {
		await tagClient.query("SET session_replication_role = replica");
		await tagClient.query(
			`INSERT INTO "TagAssignment" ("id","userId","tag","entityType","entityId") VALUES ('reads-tag-own',$2,'Minha tag','TRANSACTION','reads-tx-own'),('reads-tag-shared',$1,'Tag compartilhada','TRANSACTION','reads-tx-shared'),('reads-tag-private',$1,'Tag privada','TRANSACTION','reads-tx-private')`,
			[owner, viewer],
		);
	} finally {
		await tagClient.end();
	}
});
afterAll(() => closeDatabase());

test("own view is unchanged and reports ownership", async () => {
	const options = await listFinancialAccountOptions(viewer);
	expect(options.map(row => [row.id, row.ownerId, row.access])).toEqual([["reads-own", viewer, "OWNER"]]);
	const own = ownView(viewer);
	const rows = await queryRaw<{ account: { id: string; ownerId: string; access: string } }>(
		scopedFinancialAccountContextSql(own),
		[...scopeValues(own)],
	);
	expect(rows.map(row => [row.account.id, row.account.ownerId, row.account.access])).toEqual([
		["reads-own", viewer, "OWNER"],
	]);
	const tags = await listTagRows(own, "", undefined, 50);
	expect(tags.map(row => row.name)).toEqual(["Minha tag"]);
});

test("shared view adds only shared accounts and tags with owner and access", async () => {
	const options = await listFinancialAccountOptions(viewer, undefined, shared);
	expect(options.map(row => [row.id, row.ownerId, row.access])).toEqual([
		["reads-own", viewer, "OWNER"],
		["reads-shared", owner, "VIEW"],
	]);
	expect((await listFinancialAccountOptions(viewer, "SAVINGS", shared)).map(row => row.id)).toEqual([
		"reads-shared",
	]);
	const rows = await queryRaw<{ account: { id: string; ownerId: string; access: string } }>(
		scopedFinancialAccountContextSql(shared),
		[...scopeValues(shared)],
	);
	expect(rows.map(row => [row.account.id, row.account.ownerId, row.account.access])).toEqual([
		["reads-own", viewer, "OWNER"],
		["reads-shared", owner, "VIEW"],
	]);
	const tags = await listTagRows(shared, "", undefined, 50);
	expect(tags.map(row => row.name)).toEqual(["Minha tag", "Tag compartilhada"]);
	expect((await listTagRows(shared, "compart", undefined, 50)).map(row => row.name)).toEqual([
		"Tag compartilhada",
	]);
});

test("revoked shares fall out of every shared read", async () => {
	await queryRaw(`UPDATE "DataShare" SET "status"='REVOKED' WHERE "id"='reads-share'`);
	expect((await listFinancialAccountOptions(viewer, undefined, shared)).map(row => row.id)).toEqual([
		"reads-own",
	]);
	expect((await listTagRows(shared, "", undefined, 50)).map(row => row.name)).toEqual(["Minha tag"]);
});
