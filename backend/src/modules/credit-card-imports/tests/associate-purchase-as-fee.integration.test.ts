import { afterAll, beforeAll, expect, test } from "bun:test";
import { Client } from "pg";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const testUrl = requireFixtureUrl("NORMALIZED_PURCHASE_TEST_URL");
let client: Client;
let associate: typeof import("../application/associate-purchase-as-fee").associatePurchaseAsFee;
let ids: { fee: string; target: string; installment: string };
beforeAll(async () => {
	process.env.DATABASE_URL = testUrl;
	process.env.REDIS_URL = requireFixtureUrl("CACHE_TEST_REDIS_URL");
	process.env.BETTER_AUTH_SECRET = "local-purchase-fee-tests-secret-123456789";
	process.env.BETTER_AUTH_URL = "http://localhost:3333";
	associate = (await import("../application/associate-purchase-as-fee")).associatePurchaseAsFee;
	client = new Client({ connectionString: testUrl });
	await client.connect();
	await client.query(`
 INSERT INTO "user" ("id", "email", "name") VALUES ('purchase-fee-user', 'purchase-fee@example.test', 'Teste');
 INSERT INTO "FinancialInstitution" ("id", "userId", "name", "normalizedName") VALUES ('purchase-fee-bank', 'purchase-fee-user', 'Banco', 'banco');
 INSERT INTO "FinancialAccount" ("id", "userId", "name", "type", "institutionId") VALUES ('purchase-fee-account', 'purchase-fee-user', 'Cartão', 'CREDIT_CARD', 'purchase-fee-bank');
 INSERT INTO "CreditCard" ("id", "financialAccountId", "creditLimit", "statementDay", "dueDay") VALUES ('purchase-fee-card', 'purchase-fee-account', 5000, 10, 20);
 `);
	const { mutateCreditBook } = await import("~/modules/creditCards/application/normalized-credit-book");
	const { newBookPurchase } = await import("@zaimu/finance/credit-book");
	ids = await mutateCreditBook("purchase-fee-user", "purchase-fee-card", book => {
		const target = newBookPurchase(book, {
			description: "Compra internacional",
			installments: 1,
			purchaseDate: "2026-06-05",
			totalAmount: 100,
		});
		const fee = newBookPurchase(book, {
			description: "IOF INTERNACIONAL",
			installments: 1,
			purchaseDate: "2026-06-05",
			totalAmount: 2.36,
		});
		fee.externalId = "bank-iof";
		return {
			fee: fee.id,
			installment: book.installments.find(item => item.purchaseId === fee.id)?.id ?? fee.id,
			target: target.id,
		};
	});
	await client.query(
		`INSERT INTO "CreditPurchaseImportIdentity" ("externalId", "purchaseId") VALUES ('bank-iof-alias', $1)`,
		[ids.fee],
	);
	await client.query(
		`INSERT INTO "BankSyncRecord" ("id", "userId", "remoteAccountId", "identity", "snapshot", "state", "localKind", "localId") VALUES ('purchase-fee-record', 'purchase-fee-user', 'remote-card', 'bank-iof', '{}'::jsonb, 'APPLIED', 'PURCHASE', $1)`,
		[ids.fee],
	);
});
afterAll(async () => {
	await client?.query(`DELETE FROM "BankSyncRecord" WHERE "id"='purchase-fee-record'`);
	await client?.query(`DELETE FROM "user" WHERE "id"='purchase-fee-user'`);
	await client?.end();
	await (await import("~/shared/infra/sql")).closeDatabase();
});

test("rejects a purchase as its own target, an unknown target and another user's card", async () => {
	await expect(associate("purchase-fee-user", "purchase-fee-card", ids.fee, ids.fee)).rejects.toThrow();
	await expect(
		associate("purchase-fee-user", "purchase-fee-card", ids.fee, "missing-purchase"),
	).rejects.toThrow();
	await expect(associate("another-user", "purchase-fee-card", ids.fee, ids.target)).rejects.toThrow();
	expect(
		(await client.query(`SELECT 1 FROM "CreditPurchaseRecord" WHERE "id"=$1`, [ids.fee])).rowCount,
	).toBe(1);
});

test("the purchase becomes a fee and keeps every external id on the target", async () => {
	// The installment id of the fee is accepted like its purchase id.
	await associate("purchase-fee-user", "purchase-fee-card", ids.installment, ids.target, {
		name: "IOF INTERNACIONAL",
	});
	expect(
		(await client.query(`SELECT 1 FROM "CreditPurchaseRecord" WHERE "id"=$1`, [ids.fee])).rowCount,
	).toBe(0);
	const [target] = (await client.query(`SELECT * FROM "CreditPurchaseRecord" WHERE "id"=$1`, [ids.target]))
		.rows;
	expect(Number(target.totalAmount)).toBe(102.36);
	expect(Number(target.originalAmount)).toBe(100);
	expect(target.fees).toEqual([{ amount: 2.36, name: "IOF INTERNACIONAL", type: "FIXED" }]);
	// The legacy columns are only a mirror of `fees`, written when the book is saved.
	expect(Number(target.feeAmount)).toBe(2.36);
	expect(target.feeDescription).toBe("IOF INTERNACIONAL");
	const installments = (
		await client.query(`SELECT * FROM "CreditInstallmentRecord" WHERE "purchaseId"=$1`, [ids.target])
	).rows;
	expect(installments.map(row => Number(row.amount))).toEqual([102.36]);
	const identities = (
		await client.query(
			`SELECT "externalId" FROM "CreditPurchaseImportIdentity" WHERE "purchaseId"=$1 ORDER BY "externalId"`,
			[ids.target],
		)
	).rows;
	expect(identities.map(row => row.externalId)).toEqual(["bank-iof", "bank-iof-alias"]);
	// The bank record is kept but no longer points at a purchase, so the sync never imports it again.
	const [record] = (await client.query(`SELECT * FROM "BankSyncRecord" WHERE "id"='purchase-fee-record'`))
		.rows;
	expect(record.state).toBe("DISCARDED");
	expect(record.localId).toBeNull();
});

test("a fee that is already gone cannot be associated again", async () => {
	await expect(associate("purchase-fee-user", "purchase-fee-card", ids.fee, ids.target)).rejects.toThrow();
});
