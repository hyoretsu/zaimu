import { expect, test } from "bun:test";
import type { CreditCardStatementPurchase } from "./credit-card-statement";
import { inferCreditsFromTotal } from "./infer-credits-from-total";

const line = (description: string, amount: number): CreditCardStatementPurchase => ({
	currentInstallment: 1,
	description,
	installmentAmount: amount,
	installments: 1,
	purchaseDate: "2026-11-06",
	totalAmount: amount,
});

test("flips the unsigned line that makes the sum match the statement total", () => {
	const result = inferCreditsFromTotal(
		[line("REEMB UBER", 6), line("LOJA", 100), line("OUTRA", 50.5)],
		14450,
	);
	expect(result.map(purchase => purchase.installmentAmount)).toEqual([-6, 100, 50.5]);
});
test("leaves lines untouched when the total already matches, is impossible or is ambiguous", () => {
	const plain = [line("A", 6), line("B", 100)];
	expect(inferCreditsFromTotal(plain, 10600)).toBe(plain);
	expect(inferCreditsFromTotal(plain, 50000)).toBe(plain);
	const ambiguous = [line("A", 6), line("B", 6), line("C", 100)];
	expect(inferCreditsFromTotal(ambiguous, 10000)).toBe(ambiguous);
});
