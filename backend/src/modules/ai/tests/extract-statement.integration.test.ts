import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "sql";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { createAiGateway } from "../application/ai-gateway";
import { isAiEnabled, updateAiSettings } from "../application/ai-settings";
import { sqlAiUsageStore } from "../application/ai-usage";
import { extractStatementWithAi } from "../application/statement-extraction";
import type { AiExtractedStatement } from "../domain/ai-extraction-verifier";
import { FakeProvider } from "../infra/FakeProvider";

const url = requireFixtureUrl("DATABASE_TEST_URL");
const valid: AiExtractedStatement = {
	closingBalanceCents: 8_001,
	items: [
		{ amountCents: 5_000, date: "2025-03-02", description: "Salário", type: "INCOME" },
		{ amountCents: 1_999, date: "2025-03-10", description: "Mercado", type: "EXPENSE" },
	],
	openingBalanceCents: 5_000,
	periodEnd: "2025-03-31",
	periodStart: "2025-03-01",
};

const gatewayFor = (object: unknown) => {
	const provider = new FakeProvider({ object: () => object });
	return {
		gateway: createAiGateway({
			dailyLimit: () => 100,
			isEnabled: isAiEnabled,
			provider: () => provider,
			usage: sqlAiUsageStore,
		}),
		provider,
	};
};
const upload = (name = "extrato.pdf") => ({
	file: new File([new TextEncoder().encode("%PDF-1.4 fake")], name, { type: "application/pdf" }),
	financialAccountId: "acc",
});
const counts = async () =>
	(await queryRaw<{ count: string }>(`SELECT count(*)::text AS count FROM "TransactionImport"`))[0]?.count;

describe("POST /ai/extract-statement (application)", () => {
	beforeAll(async () => {
		const client = new Client({ connectionString: url });
		await client.connect();
		try {
			await installContractFixture(client, contract);
			await client.query(
				`INSERT INTO "user" ("id","email","name","role") VALUES ('a','a@test.invalid','A','USER')`,
			);
			await client.query(
				`INSERT INTO "FinancialAccount" ("id","userId","name") VALUES ('acc','a','Conta')`,
			);
		} finally {
			await client.end();
		}
	});
	afterAll(closeDatabase);

	test("requires consent and creates nothing without it", async () => {
		const { gateway, provider } = gatewayFor(valid);
		await expect(extractStatementWithAi("a", upload(), gateway)).rejects.toMatchObject({
			code: "AI_CONSENT_REQUIRED",
		});
		expect(provider.objectRequests).toHaveLength(0);
		expect(await counts()).toBe("0");
	});

	test("rejects a total mismatch without creating a batch", async () => {
		await updateAiSettings("a", true);
		const { gateway } = gatewayFor({ ...valid, closingBalanceCents: 8_000 });
		await expect(extractStatementWithAi("a", upload(), gateway)).rejects.toMatchObject({
			code: "AI_EXTRACTION_TOTAL_MISMATCH",
		});
		expect(await counts()).toBe("0");
	});

	test("rejects output outside the schema as invalid output", async () => {
		const { gateway } = gatewayFor({ items: "nope" });
		await expect(extractStatementWithAi("a", upload(), gateway)).rejects.toMatchObject({
			code: "AI_INVALID_OUTPUT",
		});
		expect(await counts()).toBe("0");
	});

	test("verified output becomes a pending AI batch (GENERIC) with no financial writes", async () => {
		const { gateway, provider } = gatewayFor(valid);
		const result = await extractStatementWithAi("a", upload(), gateway);
		expect(result).toMatchObject({ extractedByAi: true, ignoredCount: 0, itemCount: 2 });
		expect(provider.objectRequests[0]).toMatchObject({ task: "PDF_EXTRACTION", tier: "smart" });
		const [batch] = await queryRaw<{ provider: string; status: string }>(
			`SELECT "provider","status" FROM "TransactionImport" WHERE "id"=$1`,
			[result.importId],
		);
		expect(batch).toEqual({ provider: "GENERIC", status: "PENDING" });
		const items = await queryRaw<{ amount: string; type: string }>(
			`SELECT "amount","type" FROM "TransactionImportItem" WHERE "transactionImportId"=$1 ORDER BY "date"`,
			[result.importId],
		);
		expect(items.map(item => [Number(item.amount), item.type])).toEqual([
			[50, "INCOME"],
			[19.99, "EXPENSE"],
		]);
		expect((await queryRaw(`SELECT 1 FROM "Transaction"`)).length).toBe(0);
	});
});
