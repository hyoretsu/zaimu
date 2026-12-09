import { describe, expect, it } from "bun:test";
import { cardProductLabel } from "./card-face";

const label = (name: string, bank: string, extra: Partial<Parameters<typeof cardProductLabel>[0]> = {}) =>
	cardProductLabel({ bank, currency: "BRL", name, userCurrency: "BRL", ...extra });

describe("cardProductLabel", () => {
	it("drops the bank from the card name", () => {
		expect(label("Nubank Ultravioleta", "Nubank")).toBe("Ultravioleta");
		expect(label("Inter Black", "Inter")).toBe("Black");
		expect(label("C6 Carbon", "C6 Bank")).toBe("Carbon");
		expect(label("Banco do Brasil Ourocard", "Banco do Brasil")).toBe("Ourocard");
	});

	it("falls back when the name is only the bank", () => {
		expect(label("Nubank", "Nubank")).toBe("Cartão de crédito");
	});

	it("adds a foreign currency and the owner of a shared card", () => {
		expect(label("XP Visa Infinite", "XP", { currency: "USD" })).toBe("Visa Infinite · USD");
		expect(label("C6 Carbon", "C6 Bank", { owner: "Carlos Mendes" })).toBe("Carbon · de Carlos");
	});
});
