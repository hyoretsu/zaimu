import { describe, expect, test } from "bun:test";
import { FakeProvider } from "../../infra/FakeProvider";
import { createAiGateway } from "../ai-gateway";
import type { AiUsageRecord } from "../ai-usage";
import { askAssistant } from "./ask-assistant";

const dashboard = {
	accounts: [{ balance: 1500.5, currency: "BRL", name: "Conta", type: "CHECKING" }],
	creditCards: [],
	currency: "BRL",
	debts: { iOwe: 0, net: 0, owedToMe: 0, people: [] },
	period: { endDate: "2026-12-31", expenses: 800, income: 3000, startDate: "2026-12-01" },
};
const dispatch = async () => dashboard;

const setup = (provider: FakeProvider, enabled = true) => {
	const records: AiUsageRecord[] = [];
	const gateway = createAiGateway({
		dailyLimit: () => 100,
		isEnabled: async () => enabled,
		provider: () => provider,
		usage: { countToday: async () => records.length, record: async usage => void records.push(usage) },
	});
	return { gateway, records };
};
const ask = (provider: FakeProvider, content = "Quanto gastei?") => {
	const { gateway, records } = setup(provider);
	return {
		promise: askAssistant("u1", { messages: [{ content, role: "user" }] }, { dispatch, gateway }),
		records,
	};
};

describe("askAssistant", () => {
	test("returns the answer with citations when every number comes from a tool result", async () => {
		const provider = new FakeProvider({ text: "Você gastou R$ 800,00 e recebeu R$ 3.000,00." });
		const result = await ask(provider).promise;
		expect(result.text).toContain("800,00");
		expect(result.citations).toEqual([{ args: {}, route: "/", tool: "get_dashboard_summary" }]);
		expect(provider.toolRequests[0]?.task).toBe("ASSISTANT");
		expect(provider.toolRequests[0]?.maxSteps).toBeGreaterThan(0);
		expect(provider.toolRequests[0]?.tools.map(tool => tool.name).sort()).toEqual([
			"get_card_statements",
			"get_dashboard_summary",
			"get_debt_balances",
			"get_forecast",
			"get_period_comparison",
			"list_transactions",
		]);
	});

	test("rejects answers with numbers absent from the results after one correction attempt", async () => {
		const provider = new FakeProvider({ text: "Você gastou R$ 999,00." });
		const { promise, records } = ask(provider);
		await expect(promise).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
		expect(provider.toolRequests).toHaveLength(2);
		expect(provider.toolRequests[1]?.messages.at(-1)?.content).toContain("999,00");
		expect(records).toHaveLength(2);
	});

	test("accepts numbers the user wrote and answers without numbers", async () => {
		await expect(
			ask(new FakeProvider({ text: "Considerei os últimos 3 meses." }), "últimos 3 meses?").promise,
		).resolves.toMatchObject({ text: "Considerei os últimos 3 meses." });
		await expect(ask(new FakeProvider({ text: "   " })).promise).rejects.toMatchObject({
			code: "AI_INVALID_OUTPUT",
		});
	});

	test("requires consent and a user turn last", async () => {
		const provider = new FakeProvider();
		const { gateway } = setup(provider, false);
		await expect(
			askAssistant("u1", { messages: [{ content: "oi", role: "user" }] }, { dispatch, gateway }),
		).rejects.toMatchObject({ code: "AI_CONSENT_REQUIRED" });
		await expect(
			askAssistant("u1", { messages: [{ content: "oi", role: "assistant" }] }, { dispatch, gateway }),
		).rejects.toMatchObject({ statusCode: 422 });
		expect(provider.toolRequests).toHaveLength(0);
	});

	test("the gateway redacts what is sent while usage rows keep metadata only", async () => {
		const provider = new FakeProvider({ text: "ok" });
		const { promise, records } = ask(provider, "Meu CPF 123.456.789-09, quanto gastei?");
		await promise;
		expect(JSON.stringify(provider.toolRequests[0]?.messages)).not.toContain("123.456.789-09");
		expect(Object.keys(records[0]!).sort()).toEqual([
			"inputTokens",
			"latencyMs",
			"model",
			"outputTokens",
			"provider",
			"status",
			"task",
			"userId",
		]);
	});
});
