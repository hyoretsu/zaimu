import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import {
	crossOwnerTransferOwners,
	editableCounterpart,
	mirrorTransferEdit,
	splitTransferRows,
} from "../application/cross-owner-transfer";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "cot-owner",
	editor = "cot-editor";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();

const row = async (id: string) =>
	(
		await queryRaw<{ amount: string; date: string; description: string | null; originalAmount: string }>(
			`SELECT "amount","date"::text AS "date","description","originalAmount" FROM "Transaction" WHERE "id"=$1`,
			[id],
		)
	)[0];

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
	await client.query(await sql("../../../../../packages/sql/scripts/data-sharing.sql"));
	await client.end();
	for (const id of [owner, editor])
		await queryRaw(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
			[id, `${id}@example.test`],
		);
	await queryRaw(
		`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('cot-shared',$1,'Compartilhada','CHECKING'),('cot-mine',$2,'Minha','CHECKING')`,
		[owner, editor],
	);
	await queryRaw(
		`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('cot-share',$1,$2,'ACCEPTED')`,
		[owner, editor],
	);
	await queryRaw(
		`INSERT INTO "DataShareRule" ("id","shareId","scope","permission","entityType","entityId") VALUES ('cot-rule','cot-share','ENTITY','EDIT','FINANCIAL_ACCOUNT','cot-shared')`,
	);
});
afterAll(() => closeDatabase());

describe("transfers between people", () => {
	test("accounts of two owners are reported, one owner's accounts are not", async () => {
		expect(await crossOwnerTransferOwners(editor, "cot-shared", "cot-mine")).toEqual({
			destinationOwnerId: editor,
			originOwnerId: owner,
		});
		expect(await crossOwnerTransferOwners(editor, "cot-mine", "cot-mine")).toBeNull();
	});

	test("the split creates two one-sided rows linked to each other", async () => {
		const { destinationRow, originRow } = splitTransferRows({
			amount: "100",
			bookingCurrency: "BRL",
			currency: "BRL",
			date: "2026-02-01",
			destination: { accountId: "cot-mine", ownerId: editor },
			fees: [],
			linkedByUserId: editor,
			origin: { accountId: "cot-shared", ownerId: owner },
			originalAmount: "100",
		});
		expect(originRow.linkedByUserId).toBe(editor);
		expect(destinationRow.linkedByUserId).toBe(editor);
		expect(originRow.counterpartTransactionId).toBe(destinationRow.id);
		expect(destinationRow.counterpartTransactionId).toBe(originRow.id);
		expect(originRow.counterpartFinancialAccountId).toBe("cot-mine");
		expect(destinationRow.counterpartFinancialAccountId).toBe("cot-shared");
		expect("destinationFinancialAccountId" in originRow).toBe(false);
		expect("originFinancialAccountId" in destinationRow).toBe(false);
	});

	test("the editor edits the shared side and the change is mirrored on the owner's row", async () => {
		await queryRaw(
			`INSERT INTO "Transaction" ("id","userId","amount","originalAmount","bookingCurrency","currency","date","type","originFinancialAccountId","counterpartFinancialAccountId","counterpartTransactionId") VALUES ('cot-o',$1,50,50,'BRL','BRL','2026-02-01','TRANSFER','cot-shared','cot-mine','cot-e'),('cot-e',$2,50,50,'BRL','BRL','2026-02-01','TRANSFER',NULL,'cot-shared','cot-o')`,
			[owner, editor],
		);
		await queryRaw(
			`UPDATE "Transaction" SET "destinationFinancialAccountId"='cot-mine' WHERE "id"='cot-e'`,
		);
		expect((await editableCounterpart(editor, "cot-o"))?.ownerId).toBe(owner);
		await mirrorTransferEdit(editor, {
			amount: "80",
			bookingCurrency: "BRL",
			counterpartTransactionId: "cot-o",
			date: "2026-02-05",
			description: "Aluguel",
			originalAmount: "80",
			originFinancialAccountId: null,
		});
		const mirrored = await row("cot-o");
		expect(Number(mirrored?.amount)).toBe(80);
		expect(mirrored?.date).toBe("2026-02-05");
		expect(mirrored?.description).toBe("Aluguel");
	});

	test("after the share ends both rows stay linked but nothing is written through the link", async () => {
		await queryRaw(`DELETE FROM "DataShareRule" WHERE "id"='cot-rule'`);
		expect(await editableCounterpart(editor, "cot-o")).toBeNull();
		const before = await row("cot-o");
		await mirrorTransferEdit(editor, {
			amount: "10",
			bookingCurrency: "BRL",
			counterpartTransactionId: "cot-o",
			date: "2026-03-01",
			originalAmount: "10",
			originFinancialAccountId: null,
		});
		expect(await row("cot-o")).toEqual(before);
		const [link] = await queryRaw<{ counterpartTransactionId: string }>(
			`SELECT "counterpartTransactionId" FROM "Transaction" WHERE "id"='cot-e'`,
		);
		expect(link?.counterpartTransactionId).toBe("cot-o");
	});
});
