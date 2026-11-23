import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "sql";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";

const url = requireFixtureUrl("DATABASE_TEST_URL");
mock.module("~/modules/auth", () => ({ requireUserId: async () => "owner" }));
mock.module("~/modules/auth/session", () => ({ requireUserId: async () => "owner" }));
mock.module("~/modules/reference-rates/application/reference-rate-jobs", () => ({
	enqueueAccountYieldRecalculation: async () => undefined,
}));

const { accountHoldings, saveAccountHoldings } = await import("../application/account-holdings");
const { resolveAccountAsset } = await import("../application/account-assets");
const { getAccountBalancesAtDates } = await import("../application/get-monetary-balances-at-dates");
const { BalanceAdjustmentsController } = await import("../infra/elysia/BalanceAdjustmentsController");
const { GlobalPlugin } = await import("~/shared/infra/elysia/global");
const app = new Elysia().use(GlobalPlugin).use(BalanceAdjustmentsController);
const adjust = (body: unknown) =>
	app.handle(
		new Request("http://localhost/balance-adjustments", {
			body: JSON.stringify(body),
			headers: { "content-type": "application/json" },
			method: "POST",
		}),
	);

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await installContractFixture(client, contract);
		await client.query(
			await Bun.file(
				new URL("../../../../../packages/sql/scripts/account-transfer-guards.sql", import.meta.url),
			).text(),
		);
		await client.query(
			`INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('BRL','FIAT','Brazilian real',2),('USDC','CRYPTO','USD Coin',6),('ETH','CRYPTO','Ether',18) ON CONFLICT DO NOTHING`,
		);
	} finally {
		await client.end();
	}
	await queryRaw(
		`INSERT INTO "user" (id,email,name) VALUES ('owner','crypto-owner@test.invalid','Owner'),('other','crypto-other@test.invalid','Other')`,
	);
	await queryRaw(
		`INSERT INTO "CryptoNetwork" ("id","name","normalizedName","status") VALUES ('net-eth','Ethereum','ethereum','APPROVED'),('net-sol','Solana','solana','APPROVED')`,
	);
	await queryRaw(
		`INSERT INTO "CryptoNetwork" ("id","name","normalizedName","status","userId") VALUES ('net-private','Private','private','PENDING','other')`,
	);
	await queryRaw(
		`INSERT INTO "FinancialAccount" (id,"userId",name,type,"yieldCurrency") VALUES ('fiat','owner','Bank','CHECKING','BRL'),('wallet','owner','Wallet','CRYPTO','BRL')`,
	);
	await queryRaw(
		`INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('fiat','BRL',0)`,
	);
});
afterAll(() => closeDatabase());

const key = (row: { assetCode: string; networkId: string | null }) => `${row.assetCode}:${row.networkId}`;

describe("holdings validation", () => {
	test("a CRYPTO account holds only crypto on a visible network", async () => {
		await expect(saveAccountHoldings("wallet", [{ assetCode: "BRL" }])).rejects.toThrow("cripto");
		await expect(saveAccountHoldings("wallet", [{ assetCode: "USDC" }])).rejects.toThrow("rede");
		await expect(
			saveAccountHoldings("wallet", [{ assetCode: "USDC", networkId: "net-private" }]),
		).rejects.toThrow("Rede não encontrada");
		await expect(
			saveAccountHoldings("wallet", [
				{ assetCode: "USDC", networkId: "net-eth" },
				{ assetCode: "USDC", networkId: "net-eth" },
			]),
		).rejects.toThrow("duplicados");
	});

	test("other accounts hold only fiat without a network", async () => {
		await expect(
			saveAccountHoldings("fiat", [{ assetCode: "USDC", networkId: "net-eth" }]),
		).rejects.toThrow("Cripto");
		await expect(
			saveAccountHoldings("fiat", [{ assetCode: "BRL", networkId: "net-eth" }]),
		).rejects.toThrow("não possuem rede");
	});

	test("the same asset on two networks stays two holdings with their own opening balance", async () => {
		await saveAccountHoldings("wallet", [
			{ assetCode: "USDC", balance: "5", networkId: "net-eth" },
			{ assetCode: "USDC", networkId: "net-sol" },
		]);
		const holdings = await accountHoldings("owner", "wallet");
		expect(holdings.map(row => [key(row), Number(row.balance)])).toEqual([
			["USDC:net-eth", 5],
			["USDC:net-sol", 0],
		]);
	});

	test("removal checks history of that network only", async () => {
		await expect(
			saveAccountHoldings("wallet", [{ assetCode: "USDC", networkId: "net-sol" }]),
		).rejects.toThrow("histórico");
		await saveAccountHoldings("wallet", [
			{ assetCode: "USDC", networkId: "net-eth" },
			{ assetCode: "USDC", networkId: "net-sol" },
			{ assetCode: "ETH", networkId: "net-eth" },
		]);
		await saveAccountHoldings("wallet", [
			{ assetCode: "USDC", networkId: "net-eth" },
			{ assetCode: "ETH", networkId: "net-eth" },
		]);
		expect((await accountHoldings("owner", "wallet")).map(key)).toEqual(["ETH:net-eth", "USDC:net-eth"]);
		await saveAccountHoldings("wallet", [
			{ assetCode: "USDC", networkId: "net-eth" },
			{ assetCode: "USDC", networkId: "net-sol" },
			{ assetCode: "ETH", networkId: "net-eth" },
		]);
	});
});

describe("ledger balances per network", () => {
	test("transfers between networks and fees in a third asset move the right keys", async () => {
		await queryRaw(`DELETE FROM "BalanceAdjustment" WHERE "financialAccountId"='wallet'`);
		await queryRaw(
			`INSERT INTO "BalanceAdjustment" ("id","userId","financialAccountId","assetCode","networkId","date","balance") VALUES ('usdc-eth','owner','wallet','USDC','net-eth','2026-01-01',10),('eth-eth','owner','wallet','ETH','net-eth','2026-01-01',1)`,
		);
		await queryRaw(
			`INSERT INTO "Transaction" ("id","userId","type","amount","destinationAmount","currency","bookingCurrency","destinationCurrency","originFinancialAccountId","originNetworkId","destinationFinancialAccountId","destinationNetworkId","date","fees") VALUES ('bridge','owner','TRANSFER',4,4,'USDC','USDC','USDC','wallet','net-eth','wallet','net-sol','2026-01-02',$1::json)`,
			[
				JSON.stringify([
					{ amount: "0.01", assetCode: "ETH", name: "Gas", networkId: "net-eth", type: "FIXED" },
				]),
			],
		);
		const rows = await getAccountBalancesAtDates("owner", [new Date("2026-01-03T12:00:00Z")], ["wallet"]);
		expect(Object.fromEntries(rows.map(row => [key(row), Number(row.balance)]))).toEqual({
			"ETH:net-eth": 0.99,
			"USDC:net-eth": 6,
			"USDC:net-sol": 4,
		});
		for (const row of rows) expect(row.assetKind).toBe("CRYPTO");
	});

	test("fiat rows keep a null network", async () => {
		const rows = await getAccountBalancesAtDates("owner", [new Date("2026-01-03T12:00:00Z")], ["fiat"]);
		expect(rows.map(row => [row.assetCode, row.networkId])).toEqual([["BRL", null]]);
	});
});

describe("balance adjustments", () => {
	test("crypto adjustments require a network and fiat ones forbid it", async () => {
		const base = { balance: "1", date: "2026-02-01" };
		expect((await adjust({ ...base, assetCode: "ETH", financialAccountId: "wallet" })).status).toBe(400);
		expect(
			(
				await adjust({
					...base,
					assetCode: "BRL",
					financialAccountId: "fiat",
					networkId: "net-eth",
				})
			).status,
		).toBe(400);
		const created = await adjust({
			...base,
			assetCode: "ETH",
			financialAccountId: "wallet",
			networkId: "net-eth",
		});
		expect(created.status).toBe(200);
		expect(((await created.json()) as { networkId: string }).networkId).toBe("net-eth");
		const duplicate = await adjust({
			...base,
			assetCode: "ETH",
			financialAccountId: "wallet",
			networkId: "net-eth",
		});
		expect(duplicate.status).toBe(409);
		const otherNetwork = await adjust({
			...base,
			assetCode: "ETH",
			financialAccountId: "wallet",
			networkId: "net-sol",
		});
		expect(otherNetwork.status).toBe(200);
	});

	test("asset resolution asks for the network when several holdings share the asset", async () => {
		await expect(resolveAccountAsset("wallet", "USDC")).rejects.toThrow("Selecione a rede");
		expect((await resolveAccountAsset("wallet", "USDC", { networkId: "net-sol" })).networkId).toBe(
			"net-sol",
		);
		await expect(resolveAccountAsset("wallet", "BRL", { create: true, networkId: null })).rejects.toThrow(
			"cripto",
		);
	});
});
