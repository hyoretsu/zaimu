import { describe, expect, test } from "bun:test";
import {
	bankDate,
	bankTime,
	classifyOperation,
	compatibleTimes,
	exactMatch,
	normalizeTransaction,
	recurrenceOccurrenceMatch,
	relatedDescriptions,
} from "./normalize";
import type { RemoteTransaction } from "./remote";

const tx: RemoteTransaction = {
	accountId: "account",
	amount: 100,
	date: "2026-01-15T00:00:00.000Z",
	description: " Café   Central ",
	id: "tx-1",
	provider: "POLP",
};
describe("bank adapters", () => {
	test("preserves banking date without manufacturing midnight", () => {
		const normalized = normalizeTransaction(tx, false);
		expect(normalized.date).toBe("2026-01-15");
		expect(normalized.time).toBeNull();
		expect(bankDate("2026-01-15T23:00:00-03:00")).toBe("2026-01-15");
		expect(() => bankDate("2026-02-30")).toThrow();
		expect(bankTime("25:00")).toBeNull();
	});
	test("identity and alias are namespaced by provider", () => {
		const normalized = normalizeTransaction(tx, false);
		expect(normalized.aliases).toEqual(["polp:tx-1"]);
		expect(normalized.identity).toBe("polp:tx-1");
	});
	test("normalizes description but requires exact amount and real times", () => {
		const a = normalizeTransaction(tx, false);
		expect(exactMatch(a, { ...a, description: "cafe central", time: "12:00:00" })).toBe(true);
		expect(exactMatch({ ...a, time: "12:01:00" }, { ...a, time: "12:00:00" })).toBe(false);
		expect(exactMatch(a, { ...a, amount: 100.01 })).toBe(false);
	});
	test("multiplies the installment when the bank gives no total, but never guesses the calendar", () => {
		const result = normalizeTransaction({ ...tx, installmentNumber: 2, totalInstallments: 3 }, true);
		expect(result.totalAmount).toBe(300);
		expect(result.incomplete).toEqual(["calendar", "purchaseDate"]);
	});
	test("card purchase with a listed bill has a complete calendar", () => {
		const result = normalizeTransaction({ ...tx, billId: "bill" }, true, [
			{ closingDate: "2026-01-20", dueDate: "2026-01-28", id: "bill" },
		]);
		expect(result).toMatchObject({ dueDate: "2026-01-28", incomplete: [], statementDate: "2026-01-20" });
	});
	test("separates payments refunds fees and pending", () => {
		expect(classifyOperation({ ...tx, amount: -100, description: "Pagamento da fatura" }, true)).toBe(
			"PAYMENT",
		);
		expect(classifyOperation({ ...tx, amount: -100, category: "PAYMENT" }, false)).toBe("PAYMENT");
		expect(classifyOperation({ ...tx, amount: -100 }, true)).toBe("REFUND");
		expect(classifyOperation({ ...tx, category: "REFUND" }, true)).toBe("REFUND");
		expect(classifyOperation({ ...tx, category: "CHARGE" }, true)).toBe("CHARGE");
		expect(normalizeTransaction({ ...tx, pending: true }, false).pending).toBe(true);
	});
});

test("bank values retain KWD thousandths and use JPY integer units", () => {
	expect(normalizeTransaction({ ...tx, amount: -1.001, currencyCode: "KWD" }, false)).toMatchObject({
		amount: -1.001,
		currency: "KWD",
	});
	expect(normalizeTransaction({ ...tx, amount: 1500, currencyCode: "JPY" }, false)).toMatchObject({
		amount: 1500,
		currency: "JPY",
	});
});

test("identifies account yield credits without changing card charges", () => {
	expect(classifyOperation({ ...tx, description: "Rendimentos" }, false)).toBe("YIELD");
	expect(classifyOperation({ ...tx, category: "YIELD" }, false)).toBe("YIELD");
	expect(classifyOperation({ ...tx, amount: -100, description: "Rendimentos" }, false)).toBe("TRANSACTION");
	expect(classifyOperation({ ...tx, category: "CHARGE" }, true)).toBe("CHARGE");
});
describe("bank matching helpers", () => {
	test("times only contradict when both exist and differ beyond the tolerance", () => {
		expect(compatibleTimes(null, "10:00:00")).toBe(true);
		expect(compatibleTimes("19:52:00", "19:58:30")).toBe(true);
		expect(compatibleTimes("19:52:00", "20:30:00")).toBe(false);
		expect(compatibleTimes("19:52:00", "21:30:00", 7200)).toBe(true);
	});
	test("related descriptions ignore case and accents but not unrelated names", () => {
		expect(relatedDescriptions("Pagamento com Pix NETFLIX COM", "Netflix")).toBe(true);
		expect(relatedDescriptions("Pix enviado Imobiliária", "imobiliaria")).toBe(true);
		expect(relatedDescriptions("Pix enviado Padaria", "Netflix")).toBe(false);
		expect(relatedDescriptions("abc", "abc")).toBe(false);
	});
	test("recurrence entries match the bank by value near the date or by closeness on the same day", () => {
		const local = { amount: -55.9, date: "2026-04-10", description: "Netflix" };
		const bank = (amount: number, date: string, description = "Pix Loja") => ({
			amount,
			date,
			description,
		});
		expect(recurrenceOccurrenceMatch(bank(-55.9, "2026-04-12"), local)).toBe(true);
		expect(recurrenceOccurrenceMatch(bank(-55.9, "2026-04-14"), local)).toBe(false);
		expect(recurrenceOccurrenceMatch(bank(-59.9, "2026-04-10"), local)).toBe(true);
		expect(recurrenceOccurrenceMatch(bank(-12, "2026-04-10"), local)).toBe(false);
		expect(recurrenceOccurrenceMatch(bank(-12, "2026-04-10", "NETFLIX COM"), local)).toBe(true);
		expect(recurrenceOccurrenceMatch(bank(59.9, "2026-04-10"), local)).toBe(false);
	});
});

describe("provider enrichment", () => {
	const enriched = {
		...tx,
		amount: -50,
		categoryRef: "FOOD_AND_DRINK_FAST_FOOD",
		counterpartyName: " KFC ",
	};
	test("carries the establishment name and the category tag in the user's language", () => {
		expect(normalizeTransaction(enriched, false, [], "BR")).toMatchObject({
			storeName: "KFC",
			tags: ["Alimentação"],
		});
		expect(normalizeTransaction(enriched, false, [], "US")).toMatchObject({ tags: ["Food"] });
		expect(normalizeTransaction(enriched, false)).toMatchObject({ tags: ["Food"] });
	});
	test("leaves them empty without enrichment, for transfers and for invoice payments", () => {
		expect(normalizeTransaction(tx, false, [], "BR")).toMatchObject({ storeName: null, tags: [] });
		expect(
			normalizeTransaction(
				{ ...enriched, categoryRef: "TRANSFER_OUT_ACCOUNT_TRANSFER" },
				false,
				[],
				"BR",
			).tags,
		).toEqual([]);
		expect(normalizeTransaction({ ...enriched, category: "PAYMENT" }, false, [], "BR").tags).toEqual([]);
	});
});
