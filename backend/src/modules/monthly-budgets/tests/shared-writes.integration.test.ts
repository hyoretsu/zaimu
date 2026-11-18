import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { requireEditableOwner, resolveCreateOwner } from "~/modules/auth/ownership";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "mbw-owner",
	editor = "mbw-editor",
	viewer = "mbw-viewer",
	stranger = "mbw-stranger";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();

/** Runs a statement as `actor` the way the request plugin does (`request_user` set per transaction). */
const asActor = async <T>(actor: string, run: (client: Client) => Promise<T>) => {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await client.query("BEGIN");
		await client.query(`SELECT set_config('zaimu.request_user',$1,true)`, [actor]);
		const result = await run(client);
		await client.query("COMMIT");
		return result;
	} catch (error) {
		await client.query("ROLLBACK").catch(() => undefined);
		throw error;
	} finally {
		await client.end();
	}
};

beforeAll(async () => {
	process.env.DATABASE_URL = url;
	process.env.BETTER_AUTH_SECRET ??= "local-shared-writes-secret-123456789";
	process.env.BETTER_AUTH_URL ??= "http://localhost:3333";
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
	await client.query(await sql("../../../../../packages/sql/scripts/account-transfer-guards.sql"));
	await client.query(
		await sql("../../../../../packages/sql/migrations/app/20261118T2010_data_sharing/sharing.sql"),
	);
	await client.end();
	for (const id of [owner, editor, viewer, stranger])
		await queryRaw(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
			[id, `${id}@example.test`],
		);
	await queryRaw(
		`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('mbw-share-edit',$1,$2,'ACCEPTED'),('mbw-share-view',$1,$3,'ACCEPTED')`,
		[owner, editor, viewer],
	);
	await queryRaw(
		`INSERT INTO "DataShareRule" ("id","shareId","scope","permission","resourceType") VALUES ('mbw-rule-edit','mbw-share-edit','RESOURCE_TYPE','EDIT','BUDGETS'),('mbw-rule-view','mbw-share-view','RESOURCE_TYPE','VIEW','BUDGETS')`,
	);
	await queryRaw(
		`INSERT INTO "MonthlyBudget" ("id","userId","name","source","amount","currency","startMonth") VALUES ('mbw-existing',$1,'Existente','CUSTOM',10,'BRL','2026-01')`,
		[owner],
	);
});
afterAll(() => closeDatabase());

const insertRow = (client: Client, id: string, userId: string) =>
	client.query(
		`INSERT INTO "MonthlyBudget" ("id","userId","name","source","amount","currency","startMonth") VALUES ($1,$2,'Novo','CUSTOM',10,'BRL','2026-02')`,
		[id, userId],
	);

describe("shared monthly budget writes", () => {
	test("EDIT recipient resolves the owner for new and existing rows", async () => {
		expect(await resolveCreateOwner(editor, { ownerId: owner })).toBe(owner);
		expect(await resolveCreateOwner(editor, {})).toBe(editor);
		await expect(resolveCreateOwner(stranger, { ownerId: owner })).rejects.toThrow();
		expect(await requireEditableOwner("MonthlyBudget", "mbw-existing", editor)).toBe(owner);
		expect(await requireEditableOwner("MonthlyBudget", "mbw-existing", owner)).toBe(owner);
	});

	test("EDIT recipient creates, updates and deletes a row for the owner", async () => {
		await asActor(editor, client => insertRow(client, "mbw-new", owner));
		const [row] = await queryRaw<{ userId: string }>(
			`SELECT "userId" FROM "MonthlyBudget" WHERE "id"='mbw-new'`,
		);
		expect(row?.userId).toBe(owner);
		await asActor(editor, client =>
			client.query(`UPDATE "MonthlyBudget" SET "amount"=20 WHERE "id"='mbw-new'`),
		);
		await asActor(editor, client => client.query(`DELETE FROM "MonthlyBudget" WHERE "id"='mbw-new'`));
		expect(await queryRaw(`SELECT 1 FROM "MonthlyBudget" WHERE "id"='mbw-new'`)).toHaveLength(0);
	});

	test("VIEW recipient cannot write", async () => {
		await expect(requireEditableOwner("MonthlyBudget", "mbw-existing", viewer)).rejects.toThrow(
			"somente de leitura",
		);
		await expect(asActor(viewer, client => insertRow(client, "mbw-view", owner))).rejects.toThrow();
	});

	test("unrelated users cannot resolve or write", async () => {
		await expect(requireEditableOwner("MonthlyBudget", "mbw-existing", stranger)).rejects.toThrow();
		await expect(asActor(stranger, client => insertRow(client, "mbw-stranger", owner))).rejects.toThrow();
	});

	test("own writes are unchanged", async () => {
		await asActor(editor, client => insertRow(client, "mbw-own", editor));
		expect(await requireEditableOwner("MonthlyBudget", "mbw-own", editor)).toBe(editor);
		await asActor(editor, client => client.query(`DELETE FROM "MonthlyBudget" WHERE "id"='mbw-own'`));
	});

	test("overlap validation runs per owner", async () => {
		const { saveMonthlyBudget } = await import("../application/monthly-budgets");
		const body = {
			amount: 5,
			currency: "BRL",
			name: "Mercado",
			source: "STATEMENTS" as const,
			startMonth: "2026-03",
		};
		const first = await saveMonthlyBudget(owner, body);
		expect(first.userId).toBe(owner);
		await expect(saveMonthlyBudget(owner, body)).rejects.toThrow("Já existe planejamento");
		// The editor's own budgets do not collide with the owner's.
		expect((await saveMonthlyBudget(editor, body)).userId).toBe(editor);
	});
});
