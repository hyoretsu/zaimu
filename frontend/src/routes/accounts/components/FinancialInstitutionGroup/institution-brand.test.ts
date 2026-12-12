import { describe, expect, it } from "bun:test";
import { institutionColor, institutionMonogram } from "./institution-brand";

describe("institution brand", () => {
	it("builds the monogram from the first words, ignoring a leading Banco", () => {
		expect(institutionMonogram("Banco Inter")).toBe("IN");
		expect(institutionMonogram("Itaú")).toBe("IT");
		expect(institutionMonogram("XP Investimentos")).toBe("XI");
		expect(institutionMonogram("C6 Bank")).toBe("CB");
	});

	it("derives the same color for the same name", () => {
		expect(institutionColor("Nubank")).toBe(institutionColor("Nubank"));
		expect(institutionColor("Nubank")).toMatch(/^oklch\(0\.66 0\.17 \d+\)$/);
	});
});
