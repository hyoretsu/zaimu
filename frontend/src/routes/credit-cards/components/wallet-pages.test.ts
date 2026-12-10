import { describe, expect, test } from "bun:test";
import { pageButtons, walletPage } from "./wallet-pages";

const cards = Array.from({ length: 15 }, (_, index) => index);

describe("walletPage", () => {
	test("slices six cards per page with the range shown", () => {
		expect(walletPage(cards, 0)).toEqual({
			end: 6,
			items: [0, 1, 2, 3, 4, 5],
			page: 0,
			pageCount: 3,
			start: 1,
		});
		expect(walletPage(cards, 2)).toEqual({
			end: 15,
			items: [12, 13, 14],
			page: 2,
			pageCount: 3,
			start: 13,
		});
	});

	test("falls back to the last page when cards disappear", () => {
		expect(walletPage(cards.slice(0, 7), 2).page).toBe(1);
		expect(walletPage([], 3)).toEqual({ end: 0, items: [], page: 0, pageCount: 1, start: 1 });
	});
});

describe("pageButtons", () => {
	test("lists every page of a short wallet", () => {
		expect(pageButtons(3, 1)).toEqual([0, 1, 2]);
	});

	test("keeps the ends and the current page's neighbors of a long wallet", () => {
		expect(pageButtons(10, 0)).toEqual([0, 1, "gap", 9]);
		expect(pageButtons(10, 5)).toEqual([0, "gap", 4, 5, 6, "gap", 9]);
		expect(pageButtons(10, 9)).toEqual([0, "gap", 8, 9]);
	});
});
