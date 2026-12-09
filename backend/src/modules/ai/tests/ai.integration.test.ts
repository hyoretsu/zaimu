import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { t } from "elysia";
import { Client } from "pg";
import { closeDatabase, queryRaw } from "sql";
import contract from "../../../../../packages/sql/out/prisma/contract.json";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { getCachedSuggestion, setCachedSuggestion } from "../application/ai-cache";
import { createAiGateway } from "../application/ai-gateway";
import { getAiSettings, isAiEnabled, updateAiSettings } from "../application/ai-settings";
import { sqlAiUsageStore } from "../application/ai-usage";
import { AiConsentRequiredError } from "../domain/llm-provider";
import { FakeProvider } from "../infra/FakeProvider";
import { setAiProviderForTests } from "../infra/provider-registry";

const url = requireFixtureUrl("DATABASE_TEST_URL");
const provider = new FakeProvider({ object: () => ({ label: "x" }) });
const gateway = createAiGateway({
	dailyLimit: () => 2,
	isEnabled: isAiEnabled,
	provider: () => provider,
	usage: sqlAiUsageStore,
});
const request = {
	input: "mercado do joao",
	maxOutputTokens: 20,
	schema: t.Object({ label: t.String() }),
	system: "s",
	task: "TAG_SUGGESTION" as const,
	tier: "fast" as const,
};

describe("ai module (database)", () => {
	beforeAll(async () => {
		setAiProviderForTests(provider);
		const client = new Client({ connectionString: url });
		await client.connect();
		try {
			await installContractFixture(client, contract);
			await client.query(
				`INSERT INTO "user" ("id","email","name","role") VALUES ('a','a@test.invalid','A','USER'),('b','b@test.invalid','B','USER')`,
			);
		} finally {
			await client.end();
		}
	});
	afterAll(async () => {
		setAiProviderForTests(null);
		await closeDatabase();
	});

	test("consent is required, then granted and withdrawn per user", async () => {
		await expect(gateway.generateObject("a", request)).rejects.toBeInstanceOf(AiConsentRequiredError);
		expect(await getAiSettings("a")).toMatchObject({ available: true, consentAt: null, enabled: false });
		const enabled = await updateAiSettings("a", true);
		expect(enabled.enabled).toBe(true);
		expect(enabled.consentAt).not.toBeNull();
		expect((await getAiSettings("b")).enabled).toBe(false);
		await updateAiSettings("a", false);
		expect(await getAiSettings("a")).toMatchObject({ consentAt: null, enabled: false });
	});

	test("usage rows hold metadata only and the quota is per user", async () => {
		await updateAiSettings("a", true);
		await updateAiSettings("b", true);
		await gateway.generateObject("a", request);
		await gateway.generateObject("a", request);
		await expect(gateway.generateObject("a", request)).rejects.toMatchObject({
			code: "AI_QUOTA_EXCEEDED",
		});
		await expect(gateway.generateObject("b", request)).resolves.toBeDefined();
		const rows = await queryRaw<Record<string, unknown>>(`SELECT * FROM "AiUsage" ORDER BY "createdAt"`);
		expect(rows).toHaveLength(3);
		expect(Object.keys(rows[0] ?? {}).sort()).toEqual(
			[
				"createdAt",
				"id",
				"inputTokens",
				"latencyMs",
				"model",
				"outputTokens",
				"provider",
				"status",
				"task",
				"userId",
			].sort(),
		);
		expect(JSON.stringify(rows)).not.toContain("joao");
	});

	test("suggestion cache is isolated by user and normalized key", async () => {
		await setCachedSuggestion("a", "TAG_SUGGESTION", "  Mercado   DO João ", { tags: ["x"] });
		expect(await getCachedSuggestion("a", "TAG_SUGGESTION", "mercado do joão")).toEqual({ tags: ["x"] });
		expect(await getCachedSuggestion("b", "TAG_SUGGESTION", "mercado do joão")).toBeUndefined();
		expect(await getCachedSuggestion("a", "ENTRY_PARSING", "mercado do joão")).toBeUndefined();
	});
});
