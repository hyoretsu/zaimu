import { expect, test } from "bun:test";
import { legacyPurchaseFees, type PurchaseFee, purchaseFeeLabel, purchaseFeeTotal } from "./purchase-fees";

const iof = { amount: 2.36, name: "IOF", type: "FIXED" as const };

test("a fee without asset is a fee of the card and is not converted again", () => {
	expect(
		purchaseFeeTotal({
			bookingCurrency: "BRL",
			currency: "USD",
			exchangeRate: 6.03,
			fees: [iof],
			originalAmount: 11.17,
		}),
	).toBe(2.36);
});

test("fees in the purchase currency follow the purchase's rate", () => {
	expect(
		purchaseFeeTotal({
			bookingCurrency: "BRL",
			currency: "USD",
			exchangeRate: 5,
			fees: [{ amount: 2, assetCode: "USD", name: "Taxa", type: "FIXED" }],
			originalAmount: 10,
		}),
	).toBe(10);
});

test("percentages use the principal in the fee's own currency", () => {
	const input = { bookingCurrency: "BRL", currency: "USD", exchangeRate: 5, originalAmount: 10 };
	expect(
		purchaseFeeTotal({
			...input,
			fees: [{ amount: 10, assetCode: "USD", name: "A", type: "PERCENTAGE" }],
		}),
	).toBe(5);
	expect(purchaseFeeTotal({ ...input, fees: [{ amount: 10, name: "B", type: "PERCENTAGE" }] })).toBe(5);
});

test("fees of any other asset are not part of the booking", () => {
	expect(
		purchaseFeeTotal({
			bookingCurrency: "BRL",
			fees: [{ amount: 1, assetCode: "ETH", name: "Gas", type: "FIXED" }],
			originalAmount: 10,
		}),
	).toBe(0);
});

test("a purchase in the card's currency adds every fee once", () => {
	expect(
		purchaseFeeTotal({
			bookingCurrency: "BRL",
			fees: [iof, { amount: 5, name: "Juros", type: "PERCENTAGE" }],
			originalAmount: 100,
		}),
	).toBe(7.36);
});

test("without fees there is nothing to add, and labels join the names", () => {
	expect(purchaseFeeTotal({ bookingCurrency: "BRL", originalAmount: 10 })).toBe(0);
	expect(purchaseFeeLabel([])).toBeNull();
	expect(purchaseFeeLabel([iof, { ...iof, name: "Taxa" }])).toBe("IOF, Taxa");
});

test("a legacy single fee becomes one fee, and stored fees win", () => {
	expect(
		legacyPurchaseFees<PurchaseFee>({
			feeAmount: "1.5",
			feeDescription: "IOF do parcelamento",
			fees: [],
		}),
	).toEqual([{ amount: 1.5, name: "IOF do parcelamento", type: "FIXED" }]);
	expect(legacyPurchaseFees({ feeAmount: 3, fees: JSON.stringify([iof]) })).toEqual([iof]);
	expect(legacyPurchaseFees({ feeAmount: null, fees: null })).toEqual([]);
	expect(legacyPurchaseFees({ feeAmount: 2, feeDescription: null, fees: null })[0]?.name).toBe("Taxa");
});
