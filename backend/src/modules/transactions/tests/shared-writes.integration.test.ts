import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { requireEditableOwner, resolveCreateOwner } from "~/modules/auth/ownership";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "stw-owner",
	editor = "stw-editor",
	viewer = "stw-viewer",
	stranger = "stw-stranger";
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

const insertTransaction = (client: Client, id: string, userId: string, accountId: string) =>
	client.query(
		`INSERT INTO "Transaction" ("id","userId","amount","date","type","originFinancialAccountId") VALUES ($1,$2,5,'2026-01-10','EXPENSE',$3)`,
		[id, userId, accountId],
	);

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
	await client.query(await sql("../../../../../packages/sql/scripts/account-transfer-guards.sql"));
	await client.query(
		await sql("../../../../../packages/sql/migrations/app/20261116T1910_data_sharing/sharing.sql"),
	);
	await client.end();
	for (const id of [owner, editor, viewer, stranger])
		await queryRaw(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
			[id, `${id}@example.test`],
		);
	await queryRaw(
		`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('stw-shared',$1,'Compartilhada','CHECKING'),('stw-private',$1,'Privada','CHECKING'),('stw-mine',$2,'Minha','CHECKING')`,
		[owner, editor],
	);
	await queryRaw(
		`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('stw-share-edit',$1,$2,'ACCEPTED'),('stw-share-view',$1,$3,'ACCEPTED')`,
		[owner, editor, viewer],
	);
	await queryRaw(
		`INSERT INTO "DataShareRule" ("id","shareId","scope","permission","entityType","entityId") VALUES ('stw-rule-edit','stw-share-edit','ENTITY','EDIT','FINANCIAL_ACCOUNT','stw-shared'),('stw-rule-view','stw-share-view','ENTITY','VIEW','FINANCIAL_ACCOUNT','stw-shared')`,
	);
	await queryRaw(
		`INSERT INTO "Transaction" ("id","userId","amount","date","type","originFinancialAccountId") VALUES ('stw-t-private',$1,6,'2026-01-11','EXPENSE','stw-private')`,
		[owner],
	);
});
afterAll(() => closeDatabase());

describe("shared transaction writes", () => {
	test("create owner follows the shared account", async () => {
		expect(await resolveCreateOwner(editor, { accountIds: ["stw-shared"] })).toBe(owner);
		expect(await resolveCreateOwner(editor, { accountIds: ["stw-mine"] })).toBe(editor);
		expect(await resolveCreateOwner(editor, {})).toBe(editor);
	});

	test("mixing accounts of different owners is rejected", async () => {
		await expect(
			resolveCreateOwner(editor, { accountIds: ["stw-shared", "stw-mine"] }),
		).rejects.toThrow();
	});

	test("EDIT recipient creates, updates and deletes a transaction owned by the owner", async () => {
		await asActor(editor, client => insertTransaction(client, "stw-t-new", owner, "stw-shared"));
		const [row] = await queryRaw<{ userId: string }>(
			`SELECT "userId" FROM "Transaction" WHERE "id"='stw-t-new'`,
		);
		expect(row?.userId).toBe(owner);
		expect(await requireEditableOwner("Transaction", "stw-t-new", editor)).toBe(owner);
		await asActor(editor, client =>
			client.query(`UPDATE "Transaction" SET "amount"=9,"isHidden"=true WHERE "id"='stw-t-new'`),
		);
		const [updated] = await queryRaw<{ amount: string }>(
			`SELECT "amount" FROM "Transaction" WHERE "id"='stw-t-new'`,
		);
		expect(Number(updated?.amount)).toBe(9);
		await asActor(editor, client => client.query(`DELETE FROM "Transaction" WHERE "id"='stw-t-new'`));
		expect(await queryRaw(`SELECT 1 FROM "Transaction" WHERE "id"='stw-t-new'`)).toHaveLength(0);
	});

	test("VIEW recipient cannot write", async () => {
		await expect(requireEditableOwner("Transaction", "stw-t-private", viewer)).rejects.toThrow();
		await expect(
			asActor(viewer, client => insertTransaction(client, "stw-t-view", owner, "stw-shared")),
		).rejects.toThrow();
	});

	test("EDIT recipient cannot write outside the rule", async () => {
		await expect(requireEditableOwner("Transaction", "stw-t-private", editor)).rejects.toThrow();
		await expect(
			asActor(editor, client => insertTransaction(client, "stw-t-out", owner, "stw-private")),
		).rejects.toThrow();
		await expect(
			asActor(editor, client => client.query(`DELETE FROM "Transaction" WHERE "id"='stw-t-private'`)),
		).rejects.toThrow();
	});

	test("unrelated user cannot resolve or write", async () => {
		await expect(resolveCreateOwner(stranger, { accountIds: ["stw-shared"] })).rejects.toThrow();
		await expect(requireEditableOwner("Transaction", "stw-t-private", stranger)).rejects.toThrow();
	});

	test("own writes are unchanged", async () => {
		await asActor(editor, client => insertTransaction(client, "stw-t-own", editor, "stw-mine"));
		expect(await requireEditableOwner("Transaction", "stw-t-own", editor)).toBe(editor);
		await asActor(editor, client => client.query(`DELETE FROM "Transaction" WHERE "id"='stw-t-own'`));
	});
});
