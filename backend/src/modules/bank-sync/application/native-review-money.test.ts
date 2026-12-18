import { expect, test } from "bun:test";
import type { NormalizedRecord } from "../domain/normalize";
import { nativeReviewMoney } from "./native-review-money";

test("foreign review uses exact-date native units and leaves source snapshot intact", async () => {
	const remote = {
		amount: -1.001,
		currency: "KWD",
		date: "2026-01-02",
		totalAmount: -3.003,
	} as NormalizedRecord;
	const calls: unknown[] = [];
	const native = await nativeReviewMoney(remote, "JPY", async (...args) => {
		calls.push(args);
		return 500;
	});
	expect(native).toMatchObject({ amount: -501, currency: "JPY", totalAmount: -1502 });
	expect(remote).toMatchObject({ amount: -1.001, currency: "KWD" });
	expect(calls).toEqual([["2026-01-02", "KWD", "JPY"]]);
	expect(
		await nativeReviewMoney(native, "JPY", async () => {
			throw new Error("Double conversion");
		}),
	).toBe(native);
});
test("unpublished foreign conversion cannot silently reinterpret principal", async () => {
	const remote = { amount: 10, currency: "USD", date: "2026-01-02", totalAmount: null } as NormalizedRecord;
	await expect(
		nativeReviewMoney(remote, "BRL", async () => {
			throw new Error("Unavailable");
		}),
	).rejects.toThrow("Unavailable");
});
test("foreign purchase billed in the native currency uses the bank's value, never a rate", async () => {
	const { billedNativeMoney } = await import("./native-review-money");
	const remote = {
		amount: 11.17,
		billed: { amount: 63.54, currency: "BRL" },
		currency: "USD",
		totalAmount: 11.17,
	} as NormalizedRecord;
	expect(billedNativeMoney(remote, "BRL")).toMatchObject({
		amount: 63.54,
		currency: "BRL",
		totalAmount: 63.54,
	});
	expect(billedNativeMoney({ ...remote, billed: undefined }, "BRL")).toBeNull();
	expect(billedNativeMoney(remote, "EUR")).toBeNull();
});
