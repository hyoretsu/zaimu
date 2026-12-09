import { describe, expect, test } from "bun:test";
import { type AiExtractedStatement, verifyAiExtraction } from "./ai-extraction-verifier";

const statement = (overrides: Partial<AiExtractedStatement> = {}): AiExtractedStatement => ({
	closingBalanceCents: 10_000 + 5_000 - 1_999,
	items: [
		{ amountCents: 5_000, date: "2025-03-02", description: "Salário", type: "INCOME" },
		{ amountCents: 1_999, date: "2025-03-10", description: "Mercado", type: "EXPENSE" },
	],
	openingBalanceCents: 10_000,
	periodEnd: "2025-03-31",
	periodStart: "2025-03-01",
	...overrides,
});

const rejection = (value: AiExtractedStatement) => {
	try {
		verifyAiExtraction(value);
	} catch (error) {
		return (error as { code?: string }).code;
	}
};

describe("verifyAiExtraction", () => {
	test("accepts a consistent statement and converts cents to amounts", () => {
		expect(verifyAiExtraction(statement()).transactions).toEqual([
			{ amount: 50, date: "2025-03-02", description: "Salário", type: "INCOME" },
			{ amount: 19.99, date: "2025-03-10", description: "Mercado", type: "EXPENSE" },
		]);
	});

	test("rejects a sum that differs from the declared balances by one cent", () => {
		expect(rejection(statement({ closingBalanceCents: 13_002 }))).toBe("AI_EXTRACTION_TOTAL_MISMATCH");
	});

	test("rejects dates outside the period or invalid", () => {
		const items = statement().items;
		expect(rejection(statement({ items: [{ ...items[0]!, date: "2025-04-01" }, items[1]!] }))).toBe(
			"AI_EXTRACTION_DATE_OUT_OF_PERIOD",
		);
		expect(rejection(statement({ items: [{ ...items[0]!, date: "2025-02-30" }, items[1]!] }))).toBe(
			"AI_EXTRACTION_DATE_OUT_OF_PERIOD",
		);
		expect(rejection(statement({ periodStart: "2025-04-01" }))).toBe("AI_EXTRACTION_INVALID_PERIOD");
	});

	test("rejects duplicates by reference or by identical content", () => {
		const [income, expense] = statement().items;
		expect(
			rejection(
				statement({
					items: [
						{ ...income!, reference: "A1" },
						{ ...expense!, reference: "A1" },
					],
				}),
			),
		).toBe("AI_EXTRACTION_DUPLICATE_ITEMS");
		expect(
			rejection(
				statement({
					closingBalanceCents: 10_000 + 10_000,
					items: [income!, { ...income!, description: "  salário " }],
				}),
			),
		).toBe("AI_EXTRACTION_DUPLICATE_ITEMS");
	});

	test("rejects empty, fractional and non-positive amounts", () => {
		expect(rejection(statement({ items: [] }))).toBe("AI_EXTRACTION_EMPTY");
		const [income, expense] = statement().items;
		expect(rejection(statement({ items: [{ ...income!, amountCents: 10.5 }, expense!] }))).toBe(
			"AI_EXTRACTION_INVALID_AMOUNT",
		);
		expect(rejection(statement({ items: [{ ...income!, amountCents: 0 }, expense!] }))).toBe(
			"AI_EXTRACTION_INVALID_AMOUNT",
		);
	});
});
