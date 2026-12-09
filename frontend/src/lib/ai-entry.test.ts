import { describe, expect, test } from "bun:test";
import { type AiEntryDraft, mapAiEntryDraft, setDebtParticipant, translateAiError } from "./ai-entry";

const resolved = (id: string, name: string, creditCardId: null | string = null) => ({
	candidates: [],
	creditCardId,
	id,
	name,
	status: "RESOLVED" as const,
	text: name,
});

const base: AiEntryDraft = {
	account: null,
	amount: "25.90",
	card: null,
	currency: "BRL",
	date: "2026-12-08",
	debtSplit: null,
	description: "Almoço",
	destinationAccount: null,
	installments: null,
	kind: "EXPENSE",
	recurrence: null,
	tags: ["comida"],
};

describe("mapAiEntryDraft", () => {
	test("maps resolved targets and lists provided fields", () => {
		const values = mapAiEntryDraft({ ...base, account: resolved("acc-1", "Nubank") });
		expect(values.accountId).toBe("acc-1");
		expect(values.pending).toEqual([]);
		expect(values.filled).toEqual(["description", "amount", "currency", "date", "tags", "account"]);
	});

	test("keeps ambiguous candidates and leaves unresolved empty", () => {
		const values = mapAiEntryDraft({
			...base,
			account: {
				candidates: [
					{ id: "a", name: "Itaú Corrente" },
					{ id: "b", name: "Itaú Poupança" },
				],
				creditCardId: null,
				id: null,
				name: null,
				status: "AMBIGUOUS",
				text: "itaú",
			},
			card: {
				candidates: [],
				creditCardId: null,
				id: null,
				name: null,
				status: "UNRESOLVED",
				text: "xp",
			},
		});
		expect(values.accountId).toBeNull();
		expect(values.creditCardId).toBeNull();
		expect(values.pending.map(item => [item.slot, item.status, item.candidates.length])).toEqual([
			["account", "AMBIGUOUS", 2],
			["card", "UNRESOLVED", 0],
		]);
	});

	test("uses the credit card id, not the financial account id", () => {
		const values = mapAiEntryDraft({
			...base,
			card: resolved("fin-1", "Nubank", "card-9"),
			kind: "CARD_PURCHASE",
		});
		expect(values.creditCardId).toBe("card-9");
	});

	test("builds the debt split and flags unresolved people", () => {
		const values = mapAiEntryDraft({
			...base,
			debtSplit: {
				method: "PERCENTAGES",
				ownerIncluded: null,
				participants: [
					{ amount: null, percentage: 50, person: resolved("p1", "Ana"), shares: null },
					{
						amount: null,
						percentage: 50,
						person: {
							candidates: [],
							creditCardId: null,
							id: null,
							name: null,
							status: "UNRESOLVED",
							text: "Bia",
						},
						shares: null,
					},
				],
			},
		});
		expect(values.debtSplit).toEqual({
			mode: "PERCENTAGE",
			ownerIncluded: false,
			participants: [
				{ debtPersonId: "p1", percentage: 50 },
				{ debtPersonId: "", percentage: 50 },
			],
		});
		expect(values.pending[0].slot).toBe("debtPerson:1");
		const fixed = setDebtParticipant(values.debtSplit!, 1, "p2");
		expect(fixed.participants[1].debtPersonId).toBe("p2");
	});
});

describe("translateAiError", () => {
	test("translates known codes and never leaks them", () => {
		expect(translateAiError(new Error("AI_QUOTA_EXCEEDED"))).not.toContain("AI_");
		expect(translateAiError(new Error("AI_CONSENT_REQUIRED"))).toContain("Configurações");
		expect(
			translateAiError(new Error("Muitas solicitações. Aguarde um instante e tente novamente.")),
		).toContain("limite diário");
		expect(translateAiError(new Error("HTTP 500"))).not.toContain("HTTP");
	});
});
