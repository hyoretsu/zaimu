import { describe, expect, it } from "bun:test";
import { cardLastFourDigits, normalizeCardNetwork } from "./card-identity";

describe("normalizeCardNetwork", () => {
	it("maps Open Finance network names", () => {
		expect(normalizeCardNetwork("MASTERCARD")).toBe("MASTERCARD");
		expect(normalizeCardNetwork("american_express")).toBe("AMEX");
		expect(normalizeCardNetwork("Diners Club")).toBe("DINERS");
		expect(normalizeCardNetwork("BANDEIRA_PROPRIA")).toBe("OTHER");
	});

	it("returns null for missing or unknown names", () => {
		expect(normalizeCardNetwork(undefined)).toBeNull();
		expect(normalizeCardNetwork("")).toBeNull();
		expect(normalizeCardNetwork("UNKNOWN_NETWORK")).toBeNull();
	});
});

describe("cardLastFourDigits", () => {
	it("keeps the last four digits of masked or full numbers", () => {
		expect(cardLastFourDigits("1234")).toBe("1234");
		expect(cardLastFourDigits("**** **** **** 4821")).toBe("4821");
		expect(cardLastFourDigits("5502 0911 2233 7703")).toBe("7703");
	});

	it("returns null without four digits", () => {
		expect(cardLastFourDigits("12")).toBeNull();
		expect(cardLastFourDigits(null)).toBeNull();
	});
});
