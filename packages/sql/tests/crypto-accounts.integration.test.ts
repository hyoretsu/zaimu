import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { requireFixtureUrl } from "../../../scripts/testing/fixture";
import contract from "../migrations/snapshots/3890690c890713bfd5448c01a23f8b8857075129c22dffcc9fa11c10ad765085/contract.json";
import { installContractFixture } from "./contract-fixture";

const url = requireFixtureUrl("DATABASE_TEST_URL");
const cutover = readFileSync(
	new URL("../migrations/app/20261123T0647_crypto_accounts/cutover.sql", import.meta.url),
	"utf8",
);

async function fixture(seed: string, run: (client: Client) => Promise<void>) {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await client.query("BEGIN");
		await installContractFixture(client, contract);
		await client.query(`
INSERT INTO "user" ("id","email","name") VALUES ('owner','owner@example.test','Owner');
INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('BRL','FIAT','BRL',2),('USD','FIAT','USD',2),('BTC','CRYPTO','Bitcoin',8),('ETH','CRYPTO','Ether',18),('USDC','CRYPTO','USD Coin',6);
INSERT INTO "FinancialInstitution" ("id","name","normalizedName","status","accountTypes") VALUES ('inst','Exchange','exchange','APPROVED',ARRAY['INVESTMENT']::varchar[]);
`);
		await client.query(seed);
		await run(client);
	} finally {
		await client.query("ROLLBACK");
		await client.end();
	}
}

const walletAndExchange = `
INSERT INTO "FinancialAccount" ("id","userId","name","type","institutionId") VALUES
 ('wallet','owner','Wallet','INVESTMENT','inst'),
 ('exchange','owner','Exchange BRL','CHECKING','inst'),
 ('bank','owner','Bank','CHECKING',NULL);
INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode") VALUES
 ('wallet','BTC'),('wallet','USDC'),('wallet','BRL'),('exchange','BRL'),('exchange','BTC'),('exchange','ETH'),('bank','BRL');
INSERT INTO "BalanceAdjustment" ("id","userId","financialAccountId","assetCode","date","balance") VALUES
 ('wallet-btc','owner','wallet','BTC','2026-01-01',0.5),
 ('exchange-eth','owner','exchange','ETH','2026-01-01',2),
 ('exchange-brl','owner','exchange','BRL','2026-01-01',100);
INSERT INTO "Transaction" ("id","userId","type","amount","currency","bookingCurrency","destinationAmount","destinationCurrency","originFinancialAccountId","destinationFinancialAccountId","date","fees") VALUES
 ('swap','owner','TRANSFER',0.1,'BTC','BTC',5000,'BRL','exchange','exchange','2026-01-02','[]'),
 ('fee','owner','TRANSFER',1,'USDC','USDC',1,'USDC','wallet','exchange','2026-01-03','[{"type":"FIXED","amount":"0.002","assetCode":"ETH","name":"Gas"}]'),
 ('bank-in','owner','INCOME',10,'BRL','BRL',10,'BRL',NULL,'bank','2026-01-04','[]');
`;

describe("crypto accounts and networks migration", () => {
	test("converts crypto-only accounts in place and splits mixed accounts", () =>
		fixture(
			`
INSERT INTO "FinancialAccount" ("id","userId","name","type","institutionId") VALUES
 ('wallet','owner','Wallet','INVESTMENT','inst'),('exchange','owner','Exchange BRL','CHECKING','inst'),('bank','owner','Bank','CHECKING',NULL);
INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode") VALUES
 ('wallet','BTC'),('wallet','USDC'),('wallet','BRL'),('exchange','BRL'),('exchange','BTC'),('exchange','ETH'),('bank','BRL');
INSERT INTO "BalanceAdjustment" ("id","userId","financialAccountId","assetCode","date","balance") VALUES
 ('wallet-btc','owner','wallet','BTC','2026-01-01',0.5),('exchange-eth','owner','exchange','ETH','2026-01-01',2),('exchange-brl','owner','exchange','BRL','2026-01-01',100);
INSERT INTO "Transaction" ("id","userId","type","amount","currency","bookingCurrency","destinationAmount","destinationCurrency","originFinancialAccountId","destinationFinancialAccountId","date","fees") VALUES
 ('swap','owner','TRANSFER',0.1,'BTC','BTC',5000,'BRL','exchange','exchange','2026-01-02','[]'),
 ('wallet-out','owner','TRANSFER',1,'USDC','USDC',1,'USDC','wallet','exchange','2026-01-03','[{"type":"FIXED","amount":"0.002","assetCode":"ETH","name":"Gas"}]'),
 ('bank-in','owner','INCOME',10,'BRL','BRL',10,'BRL',NULL,'bank','2026-01-04','[]');
`,
			async client => {
				await client.query(cutover);
				const type = async (id: string) =>
					(await client.query(`SELECT "type"::text FROM "FinancialAccount" WHERE "id"=$1`, [id]))
						.rows[0]?.type;
				// Wallet has BRL declared but no fiat ledger use: crypto-only, converted in place.
				expect(await type("wallet")).toBe("CRYPTO");
				expect(await type("exchange")).toBe("CHECKING");
				expect(await type("bank")).toBe("CHECKING");
				const created = (
					await client.query(
						`SELECT "id","name","institutionId" FROM "FinancialAccount" WHERE "type"='CRYPTO' AND "id"<>'wallet'`,
					)
				).rows;
				expect(created).toHaveLength(1);
				expect(created[0]).toMatchObject({ institutionId: "inst", name: null });
				const target = created[0].id as string;

				const holdings = (
					await client.query(
						`SELECT "financialAccountId" AS account,"assetCode" AS asset,"networkId" AS network FROM "CryptoAccountHolding" ORDER BY 1,2`,
					)
				).rows;
				expect(
					holdings
						.map(
							row =>
								`${row.account === target ? "target" : row.account}:${row.asset}:${row.network}`,
						)
						.sort(),
				).toEqual([
					"target:BTC:crypto-network-bitcoin",
					"target:ETH:crypto-network-ethereum",
					"target:USDC:crypto-network-ethereum",
					"wallet:BTC:crypto-network-bitcoin",
					"wallet:ETH:crypto-network-ethereum",
					"wallet:USDC:crypto-network-ethereum",
				]);
				expect(
					(
						await client.query(
							`SELECT count(*)::int AS total FROM "FinancialAccountAsset" holding JOIN "Asset" asset ON asset."code"=holding."assetCode" WHERE asset."kind"='CRYPTO'`,
						)
					).rows[0].total,
				).toBe(0);
				expect(
					(
						await client.query(
							`SELECT "financialAccountId" FROM "FinancialAccountAsset" WHERE "assetCode"='BRL' ORDER BY 1`,
						)
					).rows.map(row => row.financialAccountId),
				).toEqual(["bank", "exchange"]);

				const adjustment = async (id: string) =>
					(
						await client.query(
							`SELECT "financialAccountId","networkId" FROM "BalanceAdjustment" WHERE "id"=$1`,
							[id],
						)
					).rows[0];
				expect(await adjustment("wallet-btc")).toEqual({
					financialAccountId: "wallet",
					networkId: "crypto-network-bitcoin",
				});
				expect(await adjustment("exchange-eth")).toEqual({
					financialAccountId: target,
					networkId: "crypto-network-ethereum",
				});
				expect(await adjustment("exchange-brl")).toEqual({
					financialAccountId: "exchange",
					networkId: null,
				});

				const swap = (await client.query(`SELECT * FROM "Transaction" WHERE "id"='swap'`)).rows[0];
				expect(swap).toMatchObject({
					destinationFinancialAccountId: "exchange",
					destinationNetworkId: null,
					originFinancialAccountId: target,
					originNetworkId: "crypto-network-bitcoin",
				});
				const out = (await client.query(`SELECT * FROM "Transaction" WHERE "id"='wallet-out'`))
					.rows[0];
				expect(out).toMatchObject({
					destinationFinancialAccountId: target,
					destinationNetworkId: "crypto-network-ethereum",
					originFinancialAccountId: "wallet",
					originNetworkId: "crypto-network-ethereum",
				});
				expect(out.fees).toEqual([
					{
						amount: "0.002",
						assetCode: "ETH",
						name: "Gas",
						networkId: "crypto-network-ethereum",
						type: "FIXED",
					},
				]);
				expect(
					(
						await client.query(
							`SELECT "originNetworkId","destinationNetworkId" FROM "Transaction" WHERE "id"='bank-in'`,
						)
					).rows[0],
				).toEqual({
					destinationNetworkId: null,
					originNetworkId: null,
				});
				expect(
					(
						await client.query(
							`SELECT "accountTypes" FROM "FinancialInstitution" WHERE "id"='inst'`,
						)
					).rows[0].accountTypes,
				).toEqual(["INVESTMENT", "CRYPTO"]);
			},
		));

	test("guards keep fiat and crypto apart afterwards", () =>
		fixture(walletAndExchange.replace(/INSERT INTO "Transaction"[\s\S]*$/, ""), async client => {
			await client.query(cutover);
			await client.query("SAVEPOINT guard");
			await expect(
				client.query(
					`INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode") VALUES ('exchange','ETH')`,
				),
			).rejects.toThrow("Only crypto accounts hold crypto assets");
			await client.query("ROLLBACK TO SAVEPOINT guard");
			await expect(
				client.query(
					`INSERT INTO "CryptoAccountHolding" ("financialAccountId","assetCode","networkId") VALUES ('wallet','BRL','crypto-network-ethereum')`,
				),
			).rejects.toThrow("Crypto accounts hold only crypto assets");
			await client.query("ROLLBACK TO SAVEPOINT guard");
			await expect(
				client.query(`UPDATE "FinancialAccount" SET "type"='CRYPTO' WHERE "id"='bank'`),
			).rejects.toThrow("cannot enter or leave the crypto type");
			await client.query("ROLLBACK TO SAVEPOINT guard");
			await expect(
				client.query(
					`INSERT INTO "BalanceAdjustment" ("id","userId","financialAccountId","assetCode","date","balance") VALUES ('dup1','owner','bank','BRL','2026-02-01',1),('dup2','owner','bank','BRL','2026-02-01',2)`,
				),
			).rejects.toThrow("duplicate key");
		}));

	test("refuses a crypto fee debited from a fiat origin", () =>
		fixture(
			`
INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('bank','owner','Bank','CHECKING');
INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode") VALUES ('bank','BRL'),('bank','ETH');
INSERT INTO "Transaction" ("id","userId","type","amount","currency","bookingCurrency","originFinancialAccountId","date","fees") VALUES
 ('bad','owner','EXPENSE',10,'BRL','BRL','bank','2026-01-01','[{"type":"FIXED","amount":"0.001","assetCode":"ETH","name":"Gas"}]');
`,
			async client => {
				await expect(client.query(cutover)).rejects.toThrow(
					"debit crypto and fiat from the same origin",
				);
			},
		));

	test("refuses crypto without a known native network", () =>
		fixture(
			`
INSERT INTO "Asset" ("code","kind","name","decimals") VALUES ('ZZZ','CRYPTO','Unknown',18);
INSERT INTO "FinancialAccount" ("id","userId","name","type") VALUES ('wallet','owner','Wallet','INVESTMENT');
INSERT INTO "FinancialAccountAsset" ("financialAccountId","assetCode") VALUES ('wallet','ZZZ');
`,
			async client => {
				await expect(client.query(cutover)).rejects.toThrow("without a native network mapping");
			},
		));
});
