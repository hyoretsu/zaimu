import { afterAll, beforeAll, expect, test } from "bun:test";
import { Client } from "pg";
import { closeDatabase, getQueryMetrics, queryRaw, withQueryMetrics } from "sql";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { resolveAccountAsset } from "../application/account-assets";
import {
	getFinancialAccountBalances,
	selectFiatAssetCodes,
} from "../application/get-financial-account-balances";

const url = requireFixtureUrl("DATABASE_TEST_URL");
const accounts = [
	{ id: "single", type: "CHECKING", userId: "owner-a" },
	{ id: "cash", type: "CASH", userId: "owner-a" },
	{ id: "two-fiat", type: "SAVINGS", userId: "owner-a" },
	{ id: "none", type: "CHECKING", userId: "owner-b" },
	{ id: "other-owner", type: "INVESTMENT", userId: "owner-b" },
	{ id: "usd", type: "CHECKING", userId: "owner-b" },
];

beforeAll(async () => {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await installContractFixture(client, contract);
		await client.query(
			`INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('BRL','FIAT','Brazilian real',2),('USD','FIAT','US dollar',2),('ETH','CRYPTO','Ether',18) ON CONFLICT DO NOTHING`,
		);
	} finally {
		await client.end();
	}
	await queryRaw(
		`INSERT INTO "user" (id,email,name) VALUES ('owner-a','a@test.invalid','A'),('owner-b','b@test.invalid','B')`,
	);
	await queryRaw(
		`INSERT INTO "FinancialAccount" (id,"userId",name,type,"yieldCurrency","isHidden") VALUES ${accounts.map(account => `('${account.id}','${account.userId}','${account.id}','${account.type}','BRL',false)`).join(",")}`,
	);
	await queryRaw(
		`INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode","balance") VALUES ('single','BRL',0),('cash','BRL',0),('two-fiat','BRL',0),('two-fiat','USD',0),('other-owner','BRL',0),('usd','USD',0)`,
	);
	await queryRaw(
		`INSERT INTO "BalanceAdjustment" ("id","userId","financialAccountId","assetCode","date","balance") VALUES ('a1','owner-a','single','BRL','2026-01-01',10),('a2','owner-a','cash','BRL','2026-01-01',20),('a3','owner-b','usd','USD','2026-01-01',30),('a4','owner-b','other-owner','BRL','2026-01-01',40),('a5','owner-a','two-fiat','BRL','2026-01-01',50)`,
	);
});
afterAll(() => closeDatabase());

test("one query picks the same fiat asset as resolving each account separately", async () => {
	const legacy = new Map<string, string>();
	for (const account of accounts) {
		const asset = await resolveAccountAsset(account.id, undefined, {
			fiatOnly: true,
			userId: account.userId,
		}).catch(() => null);
		if (asset) legacy.set(account.id, asset.assetCode);
	}
	await withQueryMetrics(async () => {
		expect([...(await selectFiatAssetCodes(accounts))].sort()).toEqual([...legacy].sort());
		expect(getQueryMetrics()?.queryCount).toBe(1);
	});
	expect(legacy.get("single")).toBe("BRL");
	expect(legacy.get("usd")).toBe("USD");
	expect(legacy.has("two-fiat")).toBeFalse();
	expect(legacy.has("none")).toBeFalse();
	// An account listed under another owner never resolves (the old call filtered by that owner).
	expect((await selectFiatAssetCodes([{ id: "single", userId: "owner-b" }])).size).toBe(0);
	expect(
		await resolveAccountAsset("single", undefined, { fiatOnly: true, userId: "owner-b" }).catch(
			() => null,
		),
	).toBeNull();
	expect((await selectFiatAssetCodes([])).size).toBe(0);
});

test("balances of several owners are read together and keep each account's own value", async () => {
	const balances = await getFinancialAccountBalances(
		accounts.map(account => account.id),
		new Date("2026-06-01T12:00:00"),
		accounts,
	);
	expect(Object.fromEntries(balances)).toEqual({
		cash: 20,
		none: 0,
		"other-owner": 40,
		single: 10,
		"two-fiat": 0,
		usd: 30,
	});
});
