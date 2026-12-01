import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { closeDatabase } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "cci-owner",
	editor = "cci-editor",
	reader = "cci-reader";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();

/** Runs statements as `actor` the way the request plugin does (`request_user` set per transaction). */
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

const insertImport = (client: Client, id: string) =>
	client.query(
		`INSERT INTO "CreditCardImport" ("id","userId","creditCardId","provider","fileName","statementDate","dueDate") VALUES ($1,$2,'cci-card','MERCADO_PAGO','fatura.pdf','2026-08-15','2026-08-20')`,
		[id, owner],
	);
const insertItem = (client: Client, id: string, importId: string) =>
	client.query(
		`INSERT INTO "CreditCardImportItem" ("id","creditCardImportId","externalId","purchaseDate","description","totalAmount","installmentAmount","isStatementCharge","metadataMissing") VALUES ($1,$2,$1,'2026-08-01','Compra',10,10,false,'[]'::json)`,
		[id, importId],
	);

beforeAll(async () => {
	process.env.DATABASE_URL = url;
	process.env.BETTER_AUTH_SECRET ??= "local-shared-imports-secret-123456789";
	process.env.BETTER_AUTH_URL ??= "http://localhost:3333";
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
	for (const id of [owner, editor, reader])
		await client.query(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
			[id, `${id}@example.test`],
		);
	await client.query(
		`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('cci-account',$1,'Cartão','CREDIT_CARD')`,
		[owner],
	);
	await client.query(
		`INSERT INTO "CreditCard" ("id","financialAccountId","creditLimit","statementDay","dueDay") VALUES ('cci-card','cci-account',1000,10,20)`,
	);
	await client.query(
		`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('cci-share-edit',$1,$2,'ACCEPTED'),('cci-share-view',$1,$3,'ACCEPTED')`,
		[owner, editor, reader],
	);
	await client.query(
		`INSERT INTO "DataShareRule" ("id","shareId","scope","entityType","entityId","permission") VALUES ('cci-rule-edit','cci-share-edit','ENTITY','FINANCIAL_ACCOUNT','cci-account','EDIT'),('cci-rule-view','cci-share-view','ENTITY','FINANCIAL_ACCOUNT','cci-account','VIEW')`,
	);
	await client.end();
});
afterAll(() => closeDatabase());

describe("shared card statement imports", () => {
	test("an EDIT recipient writes the import, its items and their tags under the owner", async () => {
		await asActor(editor, async client => {
			await insertImport(client, "cci-editor-import");
			await insertItem(client, "cci-editor-item", "cci-editor-import");
			await client.query(
				`INSERT INTO "TagAssignment" ("id","entityType","entityId","tag","userId") VALUES ('cci-tag','CREDIT_CARD_IMPORT_ITEM','cci-editor-item','mercado',$1)`,
				[owner],
			);
			await client.query(
				`UPDATE "CreditCardImportItem" SET "description"='Editada' WHERE "id"='cci-editor-item'`,
			);
			await client.query(`DELETE FROM "TagAssignment" WHERE "id"='cci-tag'`);
			await client.query(`DELETE FROM "CreditCardImportItem" WHERE "id"='cci-editor-item'`);
		});
	});

	test("a VIEW recipient cannot write import items", async () => {
		const client = new Client({ connectionString: url });
		await client.connect();
		await insertImport(client, "cci-view-import");
		await client.end();
		await expect(
			asActor(reader, client => insertItem(client, "cci-view-item", "cci-view-import")),
		).rejects.toThrow("Financial ownership changed");
	});
});
