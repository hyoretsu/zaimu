import { expect, test } from "bun:test";
import { resolveFinancialMoney } from "./financial-money";

test("foreign principal and fees convert together on original date while retaining editable source", async () => {
	const date = "2026-10-01";
	const fees = [
		{ amount: 3.5, name: "IOF", type: "PERCENTAGE" as const },
		{ amount: 2, name: "Spread", type: "PERCENTAGE" as const },
	];
	const result = await resolveFinancialMoney(
		{ amount: 100, currency: "usd", date, fees, targetCurrency: "BRL" },
		async (amount, requestedDate, from, to) => {
			expect([amount, requestedDate, from, to]).toEqual([105.5, date, "USD", "BRL"]);
			return { amount: 527.5, rate: 5 };
		},
	);
	expect(result).toEqual({
		amount: 527.5,
		bookingCurrency: "BRL",
		currency: "USD",
		exchangeRate: 5,
		feeAmount: 27.5,
		fees,
		originalAmount: 100,
	});
});
test("editing stored original principal never reapplies conversion to converted total", async () => {
	const fees = [{ amount: 1, name: "Taxa", type: "FIXED" as const }];
	const convert = async (amount: number) => ({ amount: amount * 5, rate: 5 });
	const initial = await resolveFinancialMoney(
		{ amount: 100, currency: "USD", date: "2026-10-01", fees, targetCurrency: "BRL" },
		convert,
	);
	const edited = await resolveFinancialMoney(
		{
			amount: initial.originalAmount,
			currency: initial.currency,
			date: "2026-10-02",
			fees: initial.fees,
			targetCurrency: "BRL",
		},
		convert,
	);
	expect(edited.amount).toBe(initial.amount);
});
test("explicit targetAmount and card-currency fees book directly without converting fees", async () => {
	const fees = [{ amount: 1.03, name: "IOF", type: "FIXED" as const }];
	let convertCalled = false;
	const result = await resolveFinancialMoney(
		{
			amount: 5,
			currency: "USD",
			date: "2025-06-05",
			feeCurrency: "BRL",
			fees,
			targetAmount: 29.4,
			targetCurrency: "BRL",
		},
		async () => {
			convertCalled = true;
			return { amount: 0, rate: 0 };
		},
	);
	expect(convertCalled).toBe(false);
	expect(result).toEqual({
		amount: 30.43,
		bookingCurrency: "BRL",
		currency: "USD",
		exchangeRate: 5.88,
		feeAmount: 1.03,
		fees,
		originalAmount: 5,
	});
});
test("automatic conversion adds card-currency fees in target currency without multiplying by exchange rate", async () => {
	const fees = [{ amount: 1.03, name: "IOF", type: "FIXED" as const }];
	const result = await resolveFinancialMoney(
		{
			amount: 5,
			currency: "USD",
			date: "2025-06-05",
			feeCurrency: "BRL",
			fees,
			targetCurrency: "BRL",
		},
		async (amount, requestedDate, from, to) => {
			expect([amount, requestedDate, from, to]).toEqual([5, "2025-06-05", "USD", "BRL"]);
			return { amount: 28.5, rate: 5.7 };
		},
	);
	expect(result).toEqual({
		amount: 29.53,
		bookingCurrency: "BRL",
		currency: "USD",
		exchangeRate: 5.7,
		feeAmount: 1.03,
		fees,
		originalAmount: 5,
	});
});
