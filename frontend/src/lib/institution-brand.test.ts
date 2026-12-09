import { describe, expect, it } from "bun:test";
import { findInstitutionBrand, resolveInstitutionBrand } from "./institution-brand";

describe("findInstitutionBrand", () => {
	it("matches canonical names, accents and casing", () => {
		expect(findInstitutionBrand("NU PAGAMENTOS S.A.")?.id).toBe("nubank");
		expect(findInstitutionBrand("Itaú Unibanco")?.id).toBe("itau");
		expect(findInstitutionBrand("Caixa Econômica Federal")?.id).toBe("caixa");
		expect(findInstitutionBrand("Banco do Brasil")?.id).toBe("banco-do-brasil");
	});

	it("only matches whole words", () => {
		expect(findInstitutionBrand("International Bank")).toBeUndefined();
		expect(findInstitutionBrand("Banco Inter")?.id).toBe("inter");
	});

	it("tries the names in order and skips empty ones", () => {
		expect(findInstitutionBrand(null, "", "Cartão Nubank", "Inter")?.id).toBe("nubank");
	});
});

describe("resolveInstitutionBrand", () => {
	it("returns the logo of known institutions", () => {
		expect(resolveInstitutionBrand("C6 Bank").logoUrl).toEndWith("/31872495.png");
	});

	it("gives unknown institutions a stable generated identity without a logo", () => {
		const first = resolveInstitutionBrand("Cooperativa Local");
		const again = resolveInstitutionBrand("cooperativa local");
		expect([first.color, first.cardArt]).toEqual([again.color, again.cardArt]);
		expect(first.logoUrl).toBeUndefined();
		expect(first.label).toBe("Cooperativa Local");
	});
});
