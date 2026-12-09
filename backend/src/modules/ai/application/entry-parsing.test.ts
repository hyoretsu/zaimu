import { describe, expect, test } from "bun:test";
import { AiConsentRequiredError, AiInvalidOutputError } from "../domain/llm-provider";
import { FakeProvider } from "../infra/FakeProvider";
import { createAiGateway } from "./ai-gateway";
import type { AiUsageRecord } from "./ai-usage";
import { type EntryModel, parseEntry } from "./entry-parsing";

const base: EntryModel = {
	accountText: null,
	amount: "45.90",
	cardText: null,
	currency: null,
	date: null,
	debtSplit: null,
	description: "Almoço",
	destinationAccountText: null,
	installments: null,
	kind: "EXPENSE",
	recurrence: null,
	tags: [],
};

const accounts = [
	{ id: "a1", name: "Nubank" },
	{ id: "a2", name: "Itaú Conta Corrente" },
	{ id: "a3", name: "Itaú Poupança" },
];
const cards = [{ creditCardId: "c1", id: "a9", name: "Nubank Roxinho" }];
const people = [
	{ id: "p1", name: "João" },
	{ id: "p2", name: "Maria" },
];

const run = async (model: Partial<EntryModel>, options: { enabled?: boolean; text?: string } = {}) => {
	const provider = new FakeProvider({ object: () => ({ ...base, ...model }) });
	const records: AiUsageRecord[] = [];
	const gateway = createAiGateway({
		dailyLimit: () => 100,
		isEnabled: async () => options.enabled ?? true,
		provider: () => provider,
		usage: { countToday: async () => 0, record: async r => void records.push(r) },
	});
	const deps = {
		accounts: async () => accounts,
		cards: async () => cards,
		gateway,
		people: async () => people,
	};
	const input = {
		text: options.text ?? "almoço 45,90",
		timezone: "America/Sao_Paulo",
		today: "2026-12-09",
	};
	return { provider, result: parseEntry("u1", input, deps) };
};

describe("parseEntry", () => {
	test("returns a typed draft with today as the default date and does not invent currency", async () => {
		const { result } = await run({});
		expect(await result).toMatchObject({
			account: null,
			amount: "45.90",
			currency: null,
			date: "2026-12-09",
			kind: "EXPENSE",
			tags: [],
		});
	});

	test("resolves accounts and cards of the user and keeps ambiguity as candidates", async () => {
		const { result } = await run({
			accountText: "nubank",
			cardText: "roxinho",
			installments: 3,
			kind: "CARD_PURCHASE",
		});
		const draft = await result;
		expect(draft.account).toMatchObject({ id: "a1", status: "RESOLVED" });
		expect(draft.card).toMatchObject({ creditCardId: "c1", id: "a9", status: "RESOLVED" });
		const ambiguous = await (await run({ accountText: "itau" })).result;
		expect(ambiguous.account).toMatchObject({
			candidates: [{ id: "a2" }, { id: "a3" }],
			id: null,
			status: "AMBIGUOUS",
		});
		const unknown = await (await run({ accountText: "Banco X" })).result;
		expect(unknown.account).toMatchObject({
			candidates: [],
			id: null,
			status: "UNRESOLVED",
			text: "Banco X",
		});
	});

	test("normalizes the amount with the shared decimal arithmetic and validates the currency", async () => {
		expect((await (await run({ amount: "1200", currency: "usd" })).result).amount).toBe("1200.00");
		await expect((await run({ amount: "10.999" })).result).rejects.toBeInstanceOf(AiInvalidOutputError);
		await expect((await run({ amount: "0" })).result).rejects.toBeInstanceOf(AiInvalidOutputError);
		await expect((await run({ amount: "-5" })).result).rejects.toBeInstanceOf(AiInvalidOutputError);
		await expect((await run({ amount: "abc" })).result).rejects.toBeInstanceOf(AiInvalidOutputError);
		await expect((await run({ currency: "ZZZ" })).result).rejects.toBeInstanceOf(AiInvalidOutputError);
	});

	test("rejects incoherent drafts", async () => {
		const cases: Partial<EntryModel>[] = [
			{ date: "2026-02-31" },
			{ kind: "TRANSFER" },
			{ accountText: "Nubank", destinationAccountText: "nubank", kind: "TRANSFER" },
			{ installments: 3 },
			{ cardText: "Nubank Roxinho" },
			{ kind: "RECURRENCE" },
			{
				debtSplit: {
					method: "SHARES",
					ownerIncluded: null,
					participants: [{ amount: null, percentage: null, person: "João", shares: 1 }],
				},
				kind: "INCOME",
			},
			{ description: "  " },
		];
		for (const model of cases)
			await expect((await run(model)).result).rejects.toBeInstanceOf(AiInvalidOutputError);
	});

	test("validates debt splits: percentages above 100, fixed above total, duplicates", async () => {
		const split = (
			method: "SHARES" | "PERCENTAGES" | "FIXED_AMOUNTS",
			rows: Partial<{ amount: string; percentage: number; person: string; shares: number }>[],
		) => ({
			debtSplit: {
				method,
				ownerIncluded: true,
				participants: rows.map(row => ({
					amount: null,
					percentage: null,
					person: "João",
					shares: null,
					...row,
				})),
			},
		});
		await expect(
			(await run(split("PERCENTAGES", [{ percentage: 60 }, { percentage: 50, person: "Maria" }])))
				.result,
		).rejects.toBeInstanceOf(AiInvalidOutputError);
		await expect(
			(await run(split("FIXED_AMOUNTS", [{ amount: "30" }, { amount: "20", person: "Maria" }]))).result,
		).rejects.toBeInstanceOf(AiInvalidOutputError);
		await expect(
			(await run(split("SHARES", [{ shares: 1 }, { shares: 1 }]))).result,
		).rejects.toBeInstanceOf(AiInvalidOutputError);
		await expect((await run(split("SHARES", [{ shares: 0 }]))).result).rejects.toBeInstanceOf(
			AiInvalidOutputError,
		);
		const ok = await (
			await run(split("PERCENTAGES", [{ percentage: 50 }, { percentage: 50, person: "maria" }]))
		).result;
		expect(ok.debtSplit?.participants.map(p => p.person.id)).toEqual(["p1", "p2"]);
		const fixed = await (await run(split("FIXED_AMOUNTS", [{ amount: "10.5" }]))).result;
		expect(fixed.debtSplit?.participants[0]).toMatchObject({
			amount: "10.50",
			percentage: null,
			shares: null,
		});
		const stranger = await (await run(split("SHARES", [{ person: "Zé", shares: 1 }]))).result;
		expect(stranger.debtSplit?.participants[0]?.person).toMatchObject({ id: null, status: "UNRESOLVED" });
	});

	test("passes recurrence and sanitizes tags", async () => {
		const draft = await (
			await run({
				kind: "RECURRENCE",
				recurrence: { interval: 1, unit: "MONTH" },
				tags: [" Casa ", "casa", "", "x".repeat(60)],
			})
		).result;
		expect(draft.recurrence).toEqual({ interval: 1, unit: "MONTH" });
		expect(draft.tags.length).toBeLessThanOrEqual(1);
		await expect(
			(await run({ kind: "RECURRENCE", recurrence: { interval: 0, unit: "MONTH" } })).result,
		).rejects.toBeInstanceOf(AiInvalidOutputError);
	});

	test("requires consent, redacts the text sent to the provider and never sends the user's records", async () => {
		await expect((await run({}, { enabled: false })).result).rejects.toBeInstanceOf(
			AiConsentRequiredError,
		);
		const { provider, result } = await run({}, { text: "paguei 10 pro joao, email joao@example.com" });
		await result;
		const sent = JSON.stringify(provider.objectRequests[0]);
		expect(sent).not.toContain("joao@example.com");
		expect(sent).not.toContain("Nubank");
		expect(provider.objectRequests[0]?.task).toBe("ENTRY_PARSING");
	});

	test("rejects invalid input before calling the provider", async () => {
		const provider = new FakeProvider({ object: () => base });
		const gateway = createAiGateway({
			isEnabled: async () => true,
			provider: () => provider,
			usage: { countToday: async () => 0, record: async () => undefined },
		});
		const deps = { accounts: async () => [], cards: async () => [], gateway, people: async () => [] };
		const before = provider.objectRequests.length;
		await expect(
			parseEntry("u1", { text: "x", timezone: "Mars/Base", today: "2026-12-09" }, deps),
		).rejects.toThrow();
		await expect(
			parseEntry("u1", { image: "http://x", text: "x", timezone: "UTC", today: "2026-12-09" }, deps),
		).rejects.toThrow();
		expect(provider.objectRequests.length).toBe(before);
	});
});
