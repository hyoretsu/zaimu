import { describe, expect, test } from "bun:test";
import { foldName, resolveName } from "./entry-resolution";

const accounts = [
	{ id: "1", name: "Nubank" },
	{ id: "2", name: "Itaú Conta Corrente" },
	{ id: "3", name: "Itaú Poupança" },
];

describe("resolveName", () => {
	test("folds accents and case", () => {
		expect(foldName("  ITAÚ  Poupança! ")).toBe("itau poupanca");
	});
	test("resolves an exact match ignoring accents and case", () => {
		expect(resolveName("NUBANK", accounts).match?.id).toBe("1");
		expect(resolveName("itau poupanca", accounts).match?.id).toBe("3");
	});
	test("returns candidates and no match when ambiguous", () => {
		const result = resolveName("itau", accounts);
		expect(result.match).toBeNull();
		expect(result.candidates.map(c => c.id).sort()).toEqual(["2", "3"]);
	});
	test("resolves a single convincing partial match", () => {
		expect(resolveName("itau corrente", accounts).match?.id).toBe("2");
	});
	test("never invents a match for unknown names or empty text", () => {
		expect(resolveName("Banco Inexistente", accounts)).toEqual({ candidates: [], match: null });
		expect(resolveName("  ", accounts)).toEqual({ candidates: [], match: null });
		expect(resolveName(null, accounts).match).toBeNull();
	});
});
