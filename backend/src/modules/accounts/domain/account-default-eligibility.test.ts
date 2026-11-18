import { expect, test } from "bun:test";
import { accountDefaultEligibility } from "./account-default-eligibility";

test.each(["CHECKING", "CASH"])("%s supports both defaults", type => {
	expect(accountDefaultEligibility(type, false)).toEqual({ card: false, primary: true, statements: true });
});
test.each(["SAVINGS", "INVESTMENT"])("%s supports only statement payments", type => {
	expect(accountDefaultEligibility(type, false)).toEqual({ card: false, primary: false, statements: true });
});
test("REWARDS cannot fund default payments", () => {
	expect(accountDefaultEligibility("REWARDS", false)).toEqual({
		card: false,
		primary: false,
		statements: false,
	});
});
test("CREDIT_CARD can only be the default card", () => {
	expect(accountDefaultEligibility("CREDIT_CARD", false)).toEqual({
		card: true,
		primary: false,
		statements: false,
	});
});
test.each(["CHECKING", "CASH", "SAVINGS", "INVESTMENT", "CREDIT_CARD"])(
	"hidden %s cannot be a default",
	type => {
		expect(accountDefaultEligibility(type, true)).toEqual({
			card: false,
			primary: false,
			statements: false,
		});
	},
);
