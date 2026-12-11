import { describe, expect, it } from "bun:test";
import { assertInstitutionTaxIds } from "./configuration";

describe("assertInstitutionTaxIds", () => {
	it("requires the company document for business-only institutions", () => {
		expect(() => assertInstitutionTaxIds({ businessTaxId: null }, "BUSINESS")).toThrow("CNPJ");
		expect(() => assertInstitutionTaxIds({ businessTaxId: "12345678000190" }, "BUSINESS")).not.toThrow();
	});
	it("rejects the company document for personal-only institutions", () => {
		expect(() => assertInstitutionTaxIds({ businessTaxId: "12345678000190" }, "PERSONAL")).toThrow();
		expect(() => assertInstitutionTaxIds({ businessTaxId: null }, "PERSONAL")).not.toThrow();
	});
	it("keeps the company document optional when both are served", () => {
		expect(() => assertInstitutionTaxIds({ businessTaxId: null }, "BOTH")).not.toThrow();
		expect(() => assertInstitutionTaxIds({ businessTaxId: "12345678000190" }, "BOTH")).not.toThrow();
	});
});
