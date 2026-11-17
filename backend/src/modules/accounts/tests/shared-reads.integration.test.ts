import { afterAll, beforeAll, expect, test } from "bun:test";
import { Client } from "pg";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { listCategoryRows } from "~/modules/categories/infra/elysia/CategoriesController";
import { scopeValues } from "~/modules/sharing/application/shared-scope";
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
	await client.query(
		await sql("../../../../../packages/sql/migrations/app/20261116T1910_data_sharing/sharing.sql"),
	);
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
		`INSERT INTO "Category" ("id","name","userId") VALUES ('reads-tag-own','Minha tag',$2),('reads-tag-shared','Tag compartilhada',$1),('reads-tag-private','Tag privada',$1)`,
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
		`INSERT INTO "DataShareRule" ("id","shareId","scope","categoryId","permission") VALUES ('reads-rule-tag','reads-share','TAG','reads-tag-shared','EDIT')`,
	);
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
	const tags = await listCategoryRows(viewer, "", undefined, 50);
	expect(tags.map(row => [row.id, row.ownerId, row.access])).toEqual([["reads-tag-own", viewer, "OWNER"]]);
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
	const tags = await listCategoryRows(viewer, "", undefined, 50, shared);
	expect(tags.map(row => [row.id, row.ownerId, row.access])).toEqual([
		["reads-tag-own", viewer, "OWNER"],
		["reads-tag-shared", owner, "VIEW"],
	]);
	expect((await listCategoryRows(viewer, "compart", undefined, 50, shared)).map(row => row.id)).toEqual([
		"reads-tag-shared",
	]);
});

test("revoked shares fall out of every shared read", async () => {
	await queryRaw(`UPDATE "DataShare" SET "status"='REVOKED' WHERE "id"='reads-share'`);
	expect((await listFinancialAccountOptions(viewer, undefined, shared)).map(row => row.id)).toEqual([
		"reads-own",
	]);
	expect((await listCategoryRows(viewer, "", undefined, 50, shared)).map(row => row.id)).toEqual([
		"reads-tag-own",
	]);
});
