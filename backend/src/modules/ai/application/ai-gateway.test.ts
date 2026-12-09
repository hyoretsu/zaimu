import { describe, expect, test } from "bun:test";
import { t } from "elysia";
import {
	AiConsentRequiredError,
	AiInvalidOutputError,
	AiQuotaExceededError,
	AiUnavailableError,
} from "../domain/llm-provider";
import { FakeProvider } from "../infra/FakeProvider";
import { createAiGateway } from "./ai-gateway";
import type { AiUsageRecord, AiUsageStore } from "./ai-usage";

const Schema = t.Object({ label: t.String() });

const setup = (options: { enabled?: boolean; limit?: number; provider?: FakeProvider | null } = {}) => {
	const records: AiUsageRecord[] = [];
	const usage: AiUsageStore = {
		countToday: async (userId, task) =>
			records.filter(r => r.userId === userId && r.task === task).length,
		record: async record => {
			records.push(record);
		},
	};
	const provider =
		options.provider === null
			? undefined
			: (options.provider ?? new FakeProvider({ object: () => ({ label: "ok" }) }));
	const enabledUsers = new Set(options.enabled === false ? [] : ["u1", "u2"]);
	const gateway = createAiGateway({
		dailyLimit: () => options.limit ?? 2,
		isEnabled: async userId => enabledUsers.has(userId),
		provider: () => provider,
		timeoutMs: () => 1000,
		usage,
	});
	return { gateway, provider, records };
};

const request = (input = "hello") => ({
	input,
	maxOutputTokens: 50,
	schema: Schema,
	system: "s",
	task: "TAG_SUGGESTION" as const,
	tier: "fast" as const,
});

describe("AiGateway", () => {
	test("requires consent before anything else", async () => {
		const { gateway, provider, records } = setup({ enabled: false });
		await expect(gateway.generateObject("u1", request())).rejects.toBeInstanceOf(AiConsentRequiredError);
		expect(provider?.objectRequests).toHaveLength(0);
		expect(records).toHaveLength(0);
	});

	test("is unavailable without a provider", async () => {
		const { gateway } = setup({ provider: null });
		await expect(gateway.generateObject("u1", request())).rejects.toBeInstanceOf(AiUnavailableError);
	});

	test("enforces the daily quota per user", async () => {
		const { gateway } = setup({ limit: 2 });
		await gateway.generateObject("u1", request());
		await gateway.generateObject("u1", request());
		await expect(gateway.generateObject("u1", request())).rejects.toBeInstanceOf(AiQuotaExceededError);
		await expect(gateway.generateObject("u2", request())).resolves.toBeDefined();
	});

	test("redacts input before it reaches the provider", async () => {
		const { gateway, provider } = setup();
		await gateway.generateObject("u1", request("CPF 123.456.789-09 joao@mail.com"));
		expect(provider?.objectRequests[0]?.input).toBe("CPF [CPF] [EMAIL]");
	});

	test("rejects output outside the schema and records it", async () => {
		const { gateway, records } = setup({ provider: new FakeProvider({ object: () => ({ label: 1 }) }) });
		await expect(gateway.generateObject("u1", request())).rejects.toBeInstanceOf(AiInvalidOutputError);
		expect(records[0]?.status).toBe("INVALID_OUTPUT");
	});

	test("records usage metadata without any content", async () => {
		const { gateway, records } = setup();
		await gateway.generateObject("u1", request("secret merchant"));
		expect(Object.keys(records[0] ?? {}).sort()).toEqual([
			"inputTokens",
			"latencyMs",
			"model",
			"outputTokens",
			"provider",
			"status",
			"task",
			"userId",
		]);
		expect(JSON.stringify(records)).not.toContain("secret");
		expect(records[0]).toMatchObject({ model: "fake-fast", provider: "fake", status: "OK" });
	});

	test("maps provider failures to unavailable without leaking details", async () => {
		const { gateway, records } = setup({
			provider: new FakeProvider({ failWith: new Error("boom key=sk-1") }),
		});
		const error = await gateway.generateObject("u1", request()).catch(e => e);
		expect(error).toBeInstanceOf(AiUnavailableError);
		expect(error.message).not.toContain("sk-1");
		expect(records[0]?.status).toBe("ERROR");
	});
});
