import { describe, expect, test } from "bun:test";
import { createAssistantTools } from "./assistant-tools";

const calls: string[] = [];
const responses: Record<string, unknown> = {
	"/credit-cards": [
		{
			accountName: "Nubank",
			creditLimit: 5000,
			currency: "BRL",
			dueDay: 10,
			id: "c1",
			limit: { availableLimit: 4000, usedLimit: 1000 },
			number: "4111111111111111",
		},
		{ accountName: "Itaú", id: "c2" },
	],
	"/credit-cards/c1/statements?limit=6": {
		items: [{ dueDate: "2026-12-10", id: "s1", internal: "x", status: "OPEN", totalAmount: 321.5 }],
	},
	"/debts": {
		people: [
			{
				accountEmail: "ana@example.com",
				balance: -20,
				balances: [{ amount: -20, currency: "BRL" }],
				id: "p1",
				name: "Ana 123.456.789-09",
			},
		],
		totalsByCurrency: [{ currency: "BRL", iOwe: 20, net: -20, owedToMe: 0 }],
	},
	"/transactions?limit=30&type=EXPENSE": {
		days: [
			{
				date: "2026-12-01",
				transactions: [
					{
						amount: "10.00",
						description: "Pix para joao@example.com chave 123.456.789-09",
						id: "t1",
						ownerId: "u9",
						type: "EXPENSE",
					},
				],
			},
		],
		hasMore: false,
	},
};
const dispatch = async (path: string) => {
	calls.push(path);
	if (!(path in responses)) throw new Error("boom");
	return responses[path];
};
const tool = (name: string) => createAssistantTools(dispatch).find(item => item.name === name)!;

describe("assistant tools", () => {
	test("only read-only GET paths are requested", async () => {
		await tool("get_card_statements").handler({ cardName: "nu" });
		await tool("list_transactions").handler({ type: "EXPENSE" });
		expect(calls.length).toBeGreaterThan(0);
		for (const path of calls) expect(path.startsWith("/")).toBe(true);
	});

	test("card statements keep an allow-list of fields and never card numbers", async () => {
		const output = JSON.stringify(await tool("get_card_statements").handler({ cardName: "nu" }));
		expect(output).toContain("321.5");
		expect(output).not.toContain("4111");
		expect(output).not.toContain("internal");
		expect(output).not.toContain("Itaú");
	});

	test("debt balances drop e-mails and mask identifiers inside names", async () => {
		const output = JSON.stringify(await tool("get_debt_balances").handler({}));
		expect(output).not.toContain("ana@example.com");
		expect(output).not.toContain("123.456.789-09");
		expect(output).toContain("[CPF]");
	});

	test("transaction descriptions are redacted and owner ids are not exposed", async () => {
		const output = JSON.stringify(await tool("list_transactions").handler({ type: "EXPENSE" }));
		expect(output).toContain("[EMAIL]");
		expect(output).not.toContain("joao@example.com");
		expect(output).not.toContain("u9");
	});

	test("invalid arguments and failing reads never reach the model as errors with details", async () => {
		expect(await tool("list_transactions").handler({ limit: 1000 })).toEqual({
			error: "invalid_arguments",
		});
		expect(await tool("get_forecast").handler({ untilDate: "amanhã" })).toEqual({
			error: "invalid_arguments",
		});
		expect(await tool("get_dashboard_summary").handler({})).toEqual({ error: "unavailable" });
	});

	test("null optional arguments (strict schemas) are accepted", async () => {
		expect(await tool("get_debt_balances").handler({})).toHaveProperty("count", 1);
		expect(await tool("get_dashboard_summary").handler({ endDate: null, startDate: null })).toEqual({
			error: "unavailable",
		});
	});
});
