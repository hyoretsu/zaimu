import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { removeBookPurchase } from "@zaimu/finance/credit-book";
import { Client } from "pg";
import { requireEditableOwner, resolveCreateOwner } from "~/modules/auth/ownership";
import { closeDatabase } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_URL");
const owner = "cc-writes-owner",
	editor = "cc-writes-editor",
	reader = "cc-writes-reader";
const sql = (path: string) => Bun.file(new URL(path, import.meta.url)).text();
let credit: typeof import("../application/normalized-credit-book");

beforeAll(async () => {
	process.env.DATABASE_URL = url;
	process.env.BETTER_AUTH_SECRET ??= "local-shared-cards-secret-123456789";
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
	await client.query(
		await sql("../../../../../packages/sql/migrations/app/20261118T2010_data_sharing/sharing.sql"),
	);
	for (const id of [owner, editor, reader])
		await client.query(
			`INSERT INTO "user" ("id","name","email","emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())`,
			[id, `${id}@example.test`],
		);
	await client.query(
		`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('ccw-card-account',$1,'Cartão','CREDIT_CARD'),('ccw-private-account',$1,'Privado','CREDIT_CARD'),('ccw-payer',$1,'Pagadora','CHECKING'),('ccw-editor-account',$2,'Minha','CHECKING')`,
		[owner, editor],
	);
	await client.query(
		`INSERT INTO "CreditCard" ("id","financialAccountId","creditLimit","statementDay","dueDay") VALUES ('ccw-card','ccw-card-account',1000,10,20),('ccw-private','ccw-private-account',1000,10,20)`,
	);
	await client.query(
		`INSERT INTO "DataShare" ("id","ownerId","recipientId","status") VALUES ('ccw-share-edit',$1,$2,'ACCEPTED'),('ccw-share-view',$1,$3,'ACCEPTED')`,
		[owner, editor, reader],
	);
	await client.query(
		`INSERT INTO "DataShareRule" ("id","shareId","scope","entityType","entityId","permission") VALUES ('ccw-rule-edit','ccw-share-edit','ENTITY','FINANCIAL_ACCOUNT','ccw-card-account','EDIT'),('ccw-rule-edit-payer','ccw-share-edit','ENTITY','FINANCIAL_ACCOUNT','ccw-payer','EDIT'),('ccw-rule-view','ccw-share-view','ENTITY','FINANCIAL_ACCOUNT','ccw-card-account','VIEW')`,
	);
	await client.end();
	credit = await import("../application/normalized-credit-book");
});
afterAll(() => closeDatabase());

const purchaseIds = async () =>
	(await credit.readCreditBook(owner, "ccw-card", false)).purchases.map(p => p.id);

describe("shared credit card writes", () => {
	test("owner resolves to itself for its own card", async () => {
		expect(await requireEditableOwner("CreditCard", "ccw-card", owner)).toBe(owner);
	});

	test("EDIT recipient resolves the card owner and writes purchases for the owner", async () => {
		const ownerId = await requireEditableOwner("CreditCard", "ccw-card", editor);
		expect(ownerId).toBe(owner);
		const created = await credit.mutateCreditBook(
			ownerId,
			"ccw-card",
			book =>
				credit.newBookPurchase(book, {
					description: "Compra do editor",
					installments: 2,
					purchaseDate: "2026-01-05",
					totalAmount: 100,
				}).id,
		);
		const book = await credit.readCreditBook(owner, "ccw-card", false);
		const purchase = book.purchases.find(p => p.id === created);
		expect(purchase?.userId).toBe(owner);
		await credit.mutateCreditBook(ownerId, "ccw-card", book => {
			credit.resolveBookPurchase(book, created).description = "Editada";
		});
		expect(
			(await credit.readCreditBook(owner, "ccw-card", false)).purchases.find(p => p.id === created)
				?.description,
		).toBe("Editada");
		await credit.mutateCreditBook(ownerId, "ccw-card", book => {
			removeBookPurchase(book, created);
		});
		expect(await purchaseIds()).not.toContain(created);
	});

	test("VIEW recipient cannot write", async () => {
		await expect(requireEditableOwner("CreditCard", "ccw-card", reader)).rejects.toThrow(
			"somente de leitura",
		);
	});

	test("cards outside the rule are not found for the recipient", async () => {
		await expect(requireEditableOwner("CreditCard", "ccw-private", editor)).rejects.toThrow();
		await expect(requireEditableOwner("CreditCard", "ccw-card", "cc-writes-stranger")).rejects.toThrow();
	});

	test("payment accounts must belong to the card owner", async () => {
		expect(await resolveCreateOwner(editor, { accountIds: ["ccw-payer"] })).toBe(owner);
		expect(await resolveCreateOwner(editor, { accountIds: ["ccw-editor-account"] })).toBe(editor);
		await expect(
			resolveCreateOwner(editor, { accountIds: ["ccw-payer", "ccw-editor-account"] }),
		).rejects.toThrow("pessoas diferentes");
	});
});
