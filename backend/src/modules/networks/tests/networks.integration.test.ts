import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "sql";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { listNetworkCatalog } from "../application/list-network-catalog";
import { proposeNetwork, reviewNetworkProposal } from "../application/network-proposals";
import { visibleNetwork } from "../application/visible-network";

const url = requireFixtureUrl("DATABASE_TEST_URL");
const names = async (userId: string, admin = false) =>
	(await listNetworkCatalog(userId, admin)).map(network => network.name);

describe("shared crypto network curation", () => {
	beforeAll(async () => {
		const client = new Client({ connectionString: url });
		await client.connect();
		try {
			await installContractFixture(client, contract);
			await client.query(
				`INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('BTC','CRYPTO','Bitcoin',8),('USDC','CRYPTO','USD Coin',6)`,
			);
		} finally {
			await client.end();
		}
		await queryRaw(
			`INSERT INTO "user" ("id","email","name","role") VALUES ('owner','owner@test.invalid','Owner','USER'),('other','other@test.invalid','Other','USER'),('admin','admin@test.invalid','Admin','ADMIN')`,
		);
	});
	afterAll(() => closeDatabase());

	test("admin networks are published directly", async () => {
		const created = await proposeNetwork("admin", null, "NEW", { name: "  Ethereum " });
		expect(created.status).toBe("APPROVED");
		expect(await names("other")).toContain("Ethereum");
		const [row] = await queryRaw<{ userId: string | null; version: number }>(
			`SELECT "userId","version" FROM "CryptoNetwork" WHERE "id"=$1`,
			[created.networkId],
		);
		expect(row).toEqual({ userId: null, version: 2 });
		await expect(proposeNetwork("owner", null, "NEW", { name: "ethereum" })).rejects.toThrow("Já existe");
	});

	test("user suggestions are usable by the author only until reviewed", async () => {
		const suggestion = await proposeNetwork("owner", null, "NEW", { name: "Solana" });
		expect(suggestion.status).toBe("PENDING");
		expect(await names("owner")).toContain("Solana");
		expect(await names("other")).not.toContain("Solana");
		await expect(visibleNetwork("other", suggestion.networkId)).rejects.toThrow("Rede não encontrada");
		const notifications = await queryRaw(
			`SELECT 1 FROM "AppNotification" WHERE "userId"='admin' AND "type"='NETWORK_REVIEW'`,
		);
		expect(notifications.length).toBeGreaterThan(0);
		await reviewNetworkProposal("admin", suggestion.id, "APPROVE");
		expect(await names("other")).toContain("Solana");
		expect((await visibleNetwork("other", suggestion.networkId)).status).toBe("APPROVED");
	});

	test("rejection needs a reason and keeps the network private", async () => {
		const suggestion = await proposeNetwork("owner", null, "NEW", { name: "Dubious chain" });
		await expect(reviewNetworkProposal("admin", suggestion.id, "REJECT")).rejects.toThrow("motivo");
		await reviewNetworkProposal("admin", suggestion.id, "REJECT", "Duplicada");
		expect(await names("other")).not.toContain("Dubious chain");
		expect(
			(await listNetworkCatalog("owner")).find(network => network.id === suggestion.networkId)?.status,
		).toBe("REJECTED_PRIVATE");
		await expect(reviewNetworkProposal("admin", suggestion.id, "APPROVE")).rejects.toThrow("já revisada");
	});

	test("renames require confirming a stale version", async () => {
		const network = await proposeNetwork("admin", null, "NEW", { name: "Polygon" });
		const proposal = await proposeNetwork("owner", network.networkId, "UPDATE", { name: "Polygon PoS" });
		await proposeNetwork("admin", network.networkId, "UPDATE", { name: "Polygon Chain" });
		await expect(reviewNetworkProposal("admin", proposal.id, "APPROVE")).rejects.toThrow(
			"Versão alterada",
		);
		await reviewNetworkProposal("admin", proposal.id, "APPROVE", undefined, undefined, 3);
		expect(await names("other")).toContain("Polygon PoS");
	});

	test("merging a suggestion repoints holdings, adjustments, transactions and fees", async () => {
		const [approved] = await Promise.all([proposeNetwork("admin", null, "NEW", { name: "Bitcoin" })]);
		const duplicate = await proposeNetwork("owner", null, "NEW", { name: "BTC network" });
		await queryRaw(
			`INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('wallet','owner','Wallet','CRYPTO')`,
		);
		await queryRaw(
			`INSERT INTO "CryptoAccountHolding" ("financialAccountId","assetCode","networkId") VALUES ('wallet','BTC',$1)`,
			[duplicate.networkId],
		);
		await queryRaw(
			`INSERT INTO "BalanceAdjustment" ("id","userId","financialAccountId","assetCode","networkId","date","balance") VALUES ('adjust','owner','wallet','BTC',$1,'2026-01-01',1)`,
			[duplicate.networkId],
		);
		await queryRaw(
			`INSERT INTO "Transaction" ("id","userId","type","amount","currency","bookingCurrency","originFinancialAccountId","originNetworkId","date","fees") VALUES ('tx','owner','EXPENSE',0.1,'BTC','BTC','wallet',$1,'2026-01-02',$2::json)`,
			[
				duplicate.networkId,
				JSON.stringify([
					{
						amount: "0.0001",
						assetCode: "BTC",
						name: "Fee",
						networkId: duplicate.networkId,
						type: "FIXED",
					},
				]),
			],
		);
		const merge = await proposeNetwork("owner", duplicate.networkId, "MERGE", {
			targetId: approved.networkId,
		});
		expect(merge.status).toBe("PENDING");
		await reviewNetworkProposal("admin", merge.id, "ASSOCIATE");
		const [holding] = await queryRaw<{ networkId: string }>(
			`SELECT "networkId" FROM "CryptoAccountHolding" WHERE "financialAccountId"='wallet'`,
		);
		expect(holding?.networkId).toBe(approved.networkId);
		const [adjustment] = await queryRaw<{ networkId: string }>(
			`SELECT "networkId" FROM "BalanceAdjustment" WHERE "id"='adjust'`,
		);
		expect(adjustment?.networkId).toBe(approved.networkId);
		const [transaction] = await queryRaw<{ originNetworkId: string; fees: { networkId: string }[] }>(
			`SELECT "originNetworkId","fees" FROM "Transaction" WHERE "id"='tx'`,
		);
		expect(transaction?.originNetworkId).toBe(approved.networkId);
		expect(transaction?.fees[0]?.networkId).toBe(approved.networkId);
		expect((await visibleNetwork("owner", approved.networkId)).status).toBe("APPROVED");
		expect(await names("owner", true)).not.toContain("BTC network");
	});
});
