import { describe, expect, it } from "bun:test";

if (!globalThis.window)
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
const { upsertAccountNickname } = await import("./use-account-nicknames");

describe("account nickname cache", () => {
	it("replaces or clears one nickname", () => {
		const rows = [
			{ financialAccountId: "a", nickname: "Old" },
			{ financialAccountId: "b", nickname: "Other" },
		];
		expect(upsertAccountNickname(rows, { financialAccountId: "a", nickname: "New" })).toEqual([
			{ financialAccountId: "b", nickname: "Other" },
			{ financialAccountId: "a", nickname: "New" },
		]);
		expect(upsertAccountNickname(rows, { financialAccountId: "a", nickname: null })).toEqual([
			{ financialAccountId: "b", nickname: "Other" },
		]);
	});
});
