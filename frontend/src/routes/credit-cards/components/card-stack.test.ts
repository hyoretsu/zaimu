import { describe, expect, test } from "bun:test";
import { cardMatchesSearch, stackOrder } from "./card-stack";

describe("stackOrder", () => {
	test("is empty without cards", () => {
		expect(stackOrder(0, 0)).toEqual([]);
	});

	test("shows every card of a small wallet with the focused one in front", () => {
		expect(stackOrder(3, 0)).toEqual([1, 2, 0]);
		expect(stackOrder(3, 1)).toEqual([0, 2, 1]);
		expect(stackOrder(5, 4)).toEqual([0, 1, 2, 3, 4]);
	});

	test("shows the focused card and the next ones of a large wallet, wrapping around", () => {
		expect(stackOrder(12, 0)).toEqual([4, 3, 2, 1, 0]);
		expect(stackOrder(12, 10)).toEqual([2, 1, 0, 11, 10]);
	});

	test("clamps a focus past the wallet to its last card", () => {
		expect(stackOrder(2, 7)).toEqual([0, 1]);
	});
});

describe("cardMatchesSearch", () => {
	const fields = ["Nubank Ultravioleta", "Nubank", "4821", "Mastercard"];

	test("matches everything with an empty search", () => {
		expect(cardMatchesSearch(fields, "  ")).toBe(true);
	});

	test("matches name, bank, last digits and network ignoring case and accents", () => {
		expect(cardMatchesSearch(fields, "ultravi")).toBe(true);
		expect(cardMatchesSearch(fields, "4821")).toBe(true);
		expect(cardMatchesSearch(fields, "MASTER")).toBe(true);
		expect(cardMatchesSearch(["Itaú Click", "Itaú"], "itau")).toBe(true);
	});

	test("requires every word of the search", () => {
		expect(cardMatchesSearch(fields, "nubank 4821")).toBe(true);
		expect(cardMatchesSearch(fields, "nubank visa")).toBe(false);
	});

	test("skips missing fields", () => {
		expect(cardMatchesSearch(["Cartão", null, undefined], "cartao")).toBe(true);
	});
});
