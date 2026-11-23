import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "sql";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_TEST_URL");
const currentUser = "owner";
const realSession = await import("~/modules/auth/session");
mock.module("~/modules/auth/session", () => ({ ...realSession, requireUserId: async () => currentUser }));
mock.module("~/modules/reference-rates/application/reference-rate-jobs", () => ({
	enqueueAccountYieldRecalculation: async () => undefined,
}));

const { TransactionsController } = await import("../infra/elysia/TransactionsController");
const { GlobalPlugin } = await import("~/shared/infra/elysia/global");
const { proposeNetwork } = await import("~/modules/networks/application/network-proposals");
const { saveRecurrence } = await import("~/modules/recurring/application/recurrences");
const app = new Elysia().use(GlobalPlugin).use(TransactionsController);
const create = async (body: Record<string, unknown>) => {
	const response = await app.handle(
		new Request("http://localhost/transactions", {
			body: JSON.stringify({ date: "2026-03-10", ...body }),
			headers: { "content-type": "application/json" },
			method: "POST",
		}),
	);
	return { json: (await response.json()) as Record<string, unknown>, status: response.status };
};
let ethereum = "";
let arbitrum = "";
let bitcoin = "";
let pendingOfOther = "";

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await installContractFixture(client, contract);
		for (const extension of ["pgcrypto", "pg_trgm", "unaccent"])
			await client.query(`CREATE EXTENSION IF NOT EXISTS ${extension} WITH SCHEMA public`);
		for (const script of [
			"../../../../../packages/sql/scripts/account-transfer-guards.sql",
			"../../../../../packages/sql/migrations/app/20261118T2010_data_sharing/sharing.sql",
		])
			await client.query(await Bun.file(new URL(script, import.meta.url)).text());
		await client.query(
			`INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('BRL','FIAT','Brazilian real',2),('USD','FIAT','US dollar',2),('BTC','CRYPTO','Bitcoin',8),('ETH','CRYPTO','Ether',18),('USDC','CRYPTO','USD Coin',6) ON CONFLICT DO NOTHING`,
		);
	} finally {
		await client.end();
	}
	await queryRaw(
		`INSERT INTO "user" (id,email,name,role) VALUES ('owner','tx-owner@test.invalid','Owner','USER'),('other','tx-other@test.invalid','Other','USER'),('admin','tx-admin@test.invalid','Admin','ADMIN')`,
	);
	ethereum = (await proposeNetwork("admin", null, "NEW", { name: "Ethereum" })).networkId;
	arbitrum = (await proposeNetwork("admin", null, "NEW", { name: "Arbitrum" })).networkId;
	bitcoin = (await proposeNetwork("admin", null, "NEW", { name: "Bitcoin" })).networkId;
	pendingOfOther = (await proposeNetwork("other", null, "NEW", { name: "Secret chain" })).networkId;
	await queryRaw(
		`WITH accounts AS (INSERT INTO "FinancialAccount" (id,"userId",name,type) VALUES ('wallet','owner','Wallet','CRYPTO'),('cold','owner','Cold','CRYPTO'),('bank','owner','Bank','CHECKING'),('bank2','owner','Bank 2','CHECKING') RETURNING "id") INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('bank','BRL',0),('bank2','BRL',0)`,
	);
}, 60_000);
afterAll(() => closeDatabase());

test("crypto transfer on a network declares holdings and stores both networks", async () => {
	const { json, status } = await create({
		amount: "0.5",
		currency: "BTC",
		destinationFinancialAccountId: "cold",
		destinationNetworkId: bitcoin,
		fees: [{ amount: "0.0001", assetCode: "BTC", name: "Rede", networkId: bitcoin, type: "FIXED" }],
		originFinancialAccountId: "wallet",
		originNetworkId: bitcoin,
		type: "TRANSFER",
	});
	expect(status).toBe(200);
	expect(json).toMatchObject({
		bookingCurrency: "BTC",
		destinationNetworkId: bitcoin,
		originNetworkId: bitcoin,
	});
	const holdings = await queryRaw<{ accountId: string }>(
		`SELECT "financialAccountId" AS "accountId" FROM "CryptoAccountHolding" WHERE "assetCode"='BTC' AND "networkId"=$1 ORDER BY 1`,
		[bitcoin],
	);
	expect(holdings.map(row => row.accountId)).toEqual(["cold", "wallet"]);
});

test("cross-network transfer inside one account pays its fee in the native asset", async () => {
	const { json, status } = await create({
		amount: "100",
		currency: "USDC",
		destinationFinancialAccountId: "wallet",
		destinationNetworkId: arbitrum,
		fees: [{ amount: "0.002", assetCode: "ETH", name: "Gas", networkId: ethereum, type: "FIXED" }],
		originFinancialAccountId: "wallet",
		originNetworkId: ethereum,
		type: "TRANSFER",
	});
	expect(status).toBe(200);
	expect(json).toMatchObject({ destinationNetworkId: arbitrum, originNetworkId: ethereum });
	const holdings = await queryRaw<{ assetCode: string; networkId: string }>(
		`SELECT "assetCode","networkId" FROM "CryptoAccountHolding" WHERE "financialAccountId"='wallet' AND "networkId" IN ($1,$2)`,
		[ethereum, arbitrum],
	);
	expect(holdings.map(row => `${row.assetCode}:${row.networkId}`).toSorted()).toEqual(
		[`ETH:${ethereum}`, `USDC:${arbitrum}`, `USDC:${ethereum}`].toSorted(),
	);
});

test("the same account, asset and network is not a transfer", async () => {
	const { json, status } = await create({
		amount: "1",
		currency: "USDC",
		destinationFinancialAccountId: "wallet",
		destinationNetworkId: ethereum,
		originFinancialAccountId: "wallet",
		originNetworkId: ethereum,
		type: "TRANSFER",
	});
	expect(status).toBe(409);
	expect(JSON.stringify(json)).toContain("mesma conta");
});

test("crypto sides need a visible network and fiat sides forbid one", async () => {
	const base = { amount: "1", currency: "BTC", originFinancialAccountId: "wallet" };
	expect((await create({ ...base, originNetworkId: null })).status).toBe(400);
	expect((await create({ ...base, originNetworkId: pendingOfOther })).status).toBe(404);
	const fiat = await create({
		amount: "10",
		currency: "BRL",
		originFinancialAccountId: "bank",
		originNetworkId: ethereum,
	});
	expect(fiat.status).toBe(400);
	expect(JSON.stringify(fiat.json)).toContain("não aceitam rede");
	const cryptoOnFiat = await create({ amount: "1", currency: "BTC", originFinancialAccountId: "bank" });
	expect(cryptoOnFiat.status).toBe(400);
	const fiatOnCrypto = await create({
		amount: "10",
		currency: "BRL",
		originFinancialAccountId: "wallet",
		originNetworkId: ethereum,
	});
	expect(fiatOnCrypto.status).toBe(400);
});

test("crypto fees need a network and a crypto origin; fiat fees need a fiat origin", async () => {
	const noNetwork = await create({
		amount: "100",
		currency: "USDC",
		fees: [{ amount: "0.002", assetCode: "ETH", name: "Gas", type: "FIXED" }],
		originFinancialAccountId: "wallet",
		originNetworkId: ethereum,
	});
	expect(noNetwork.status).toBe(400);
	expect(JSON.stringify(noNetwork.json)).toContain("rede da taxa");
	const fromFiat = await create({
		amount: "10",
		currency: "BRL",
		fees: [{ amount: "0.002", assetCode: "ETH", name: "Gas", networkId: ethereum, type: "FIXED" }],
		originFinancialAccountId: "bank",
	});
	expect(fromFiat.status).toBe(400);
	expect(JSON.stringify(fromFiat.json)).toContain("origem cripto");
	const fiatFeeFromCrypto = await create({
		amount: "1",
		currency: "BTC",
		fees: [{ amount: "1", assetCode: "BRL", name: "Taxa", type: "FIXED" }],
		originFinancialAccountId: "wallet",
		originNetworkId: bitcoin,
	});
	expect(fiatFeeFromCrypto.status).toBe(400);
});

test("a crypto transaction can be moved to another network by patch", async () => {
	const { json } = await create({
		amount: "1",
		currency: "ETH",
		originFinancialAccountId: "wallet",
		originNetworkId: ethereum,
	});
	const patched = await app.handle(
		new Request(`http://localhost/transactions/${json.id}`, {
			body: JSON.stringify({ originNetworkId: arbitrum }),
			headers: { "content-type": "application/json" },
			method: "PATCH",
		}),
	);
	expect(patched.status).toBe(200);
	expect(await patched.json()).toMatchObject({ originNetworkId: arbitrum });
	const cleared = await app.handle(
		new Request(`http://localhost/transactions/${json.id}`, {
			body: JSON.stringify({ originNetworkId: null }),
			headers: { "content-type": "application/json" },
			method: "PATCH",
		}),
	);
	expect(cleared.status).toBe(400);
});

test("fiat-only flows reject crypto accounts", async () => {
	await expect(
		saveRecurrence("owner", {
			amount: 10,
			currency: "BRL",
			interval: 1,
			movement: "EXPENSE",
			name: "Assinatura",
			originFinancialAccountId: "wallet",
			startDate: "2026-04-01",
			unit: "MONTH",
		} as never),
	).rejects.toThrow("Contas cripto não podem ser usadas");
	// Loans, cards, imports and payment suggestions pick accounts through the ownership assertion.
	const { assertBalanceAccountOwnership } = await import("~/modules/auth/ownership");
	await expect(assertBalanceAccountOwnership("wallet", "owner")).rejects.toThrow("Contas cripto não podem");
	await expect(
		assertBalanceAccountOwnership("wallet", "owner", { allowCrypto: true }),
	).resolves.toBeUndefined();
	// Card payments and recurrence occurrences are fiat-only even when they go through the ledger.
	const { resolveTransactionNetworks } = await import("../application/transaction-networks");
	await expect(
		resolveTransactionNetworks({
			bookingCurrency: "BTC",
			currency: "BTC",
			fiatOnly: true,
			originAccountId: "wallet",
			originNetworkId: bitcoin,
			type: "EXPENSE",
			userId: "owner",
		}),
	).rejects.toThrow("Contas cripto não podem");
});
