import { describe, expect, test } from "bun:test";
import { normalizeTags } from "./tag-text";

describe("normalizeTags", () => {
	test("trims, collapses whitespace and drops blanks and case-insensitive repeats", () => {
		expect(normalizeTags([" Lazer ", "lazer", "", "Mercado   Livre", "mercado livre"])).toEqual([
			"Lazer",
			"Mercado Livre",
		]);
	});

	test("accepts a missing list", () => {
		expect(normalizeTags(undefined)).toEqual([]);
	});

	test("rejects text beyond 50 characters and more than 20 tags", () => {
		expect(() => normalizeTags(["x".repeat(51)])).toThrow();
		expect(() => normalizeTags(Array.from({ length: 21 }, (_, index) => `t${index}`))).toThrow();
	});
});
