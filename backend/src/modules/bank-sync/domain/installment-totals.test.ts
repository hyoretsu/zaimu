import { describe, expect, test } from "bun:test";
import { installmentPlanTotals, withInstallmentTotals } from "./installment-totals";
import { normalizeTransaction } from "./normalize";
import type { RemoteTransaction } from "./remote";

const part = (number: number, over: Partial<RemoteTransaction> = {}): RemoteTransaction => ({
	accountId: "card",
	amount: 19.37,
	billId: `bill-${number}`,
	currencyCode: "BRL",
	date: "2026-02-17",
	description: `Aliexpress ${number}/3`,
	id: `tx-${number}`,
	installmentNumber: number,
	provider: "POLP",
	purchaseDate: "2026-02-17",
	purchaseTime: "21:05:20",
	totalInstallments: 3,
	...over,
});

describe("installment plan totals", () => {
	test("sums the real installments of a complete plan, whatever the bank wrote in the description", () => {
		const totals = installmentPlanTotals([
			part(1, { amount: 19.36 }),
			part(2, { description: "ALIEXPRESS BR 2/3" }),
			part(3),
		]);
		expect(totals.get("tx-1")).toBe(58.1);
		expect(totals.get("tx-3")).toBe(58.1);
	});
	test("leaves a plan alone when an installment is missing or repeated", () => {
		expect(installmentPlanTotals([part(1), part(3)]).size).toBe(0);
		expect(installmentPlanTotals([part(1), part(2), part(3), part(3, { id: "dup" })]).size).toBe(0);
	});
	test("keeps purchases of the same day apart by time and installment count", () => {
		const other = (n: number) => part(n, { amount: 100, id: `other-${n}`, purchaseTime: "21:07:00" });
		const totals = installmentPlanTotals([part(1), part(2), part(3), other(1), other(2)]);
		expect(totals.get("tx-2")).toBe(58.11);
		expect(totals.has("other-1")).toBe(false);
	});
	test("never touches refunds, unknown currency, missing purchase time or a total the bank gave", () => {
		const plan = [1, 2, 3];
		for (const over of [
			{ category: "REFUND" as const },
			{ currencyUnknown: true },
			{ purchaseTime: undefined },
			{ totalAmount: 60 },
		])
			expect(installmentPlanTotals(plan.map(n => part(n, over))).size).toBe(0);
	});
	test("fills the total across pages so the record stops being incomplete", async () => {
		async function* feed() {
			yield [part(1), part(2)];
			yield [part(3)];
		}
		const bills = [1, 2, 3].map(n => ({
			closingDate: "2026-03-01",
			dueDate: "2026-03-08",
			id: `bill-${n}`,
		}));
		const records = [];
		for await (const page of withInstallmentTotals(feed()))
			for (const tx of page) records.push(normalizeTransaction(tx, true, bills));
		expect(records.map(record => record.totalAmount)).toEqual([58.11, 58.11, 58.11]);
		expect(records.every(record => record.incomplete.length === 0)).toBe(true);
	});
});

describe("installment streaming", () => {
	const collect = async (pages: RemoteTransaction[][]) => {
		const out: RemoteTransaction[][] = [];
		async function* feed() {
			yield* pages;
		}
		for await (const page of withInstallmentTotals(feed())) out.push(page);
		return out;
	};
	test("a plain purchase goes out before the rest of the feed is read", async () => {
		const plain = part(1, { id: "plain", installmentNumber: undefined, totalInstallments: undefined });
		const out = await collect([[plain, part(1)], [part(2)], [part(3)]]);
		expect(out[0]?.map(tx => tx.id)).toEqual(["plain"]);
	});
	test("a plan goes out, with its total, as soon as its last installment is read", async () => {
		const out = await collect([
			[part(1)],
			[part(2)],
			[part(3)],
			[part(1, { id: "later", purchaseTime: "22:00:00" })],
		]);
		expect(out[0]?.map(tx => tx.totalAmount)).toEqual([58.11, 58.11, 58.11]);
		expect(out[0]).toHaveLength(3);
		expect(out[1]?.map(tx => tx.id)).toEqual(["later"]);
		expect(out[1]?.[0]?.totalAmount).toBeUndefined();
	});
	test("an incomplete plan goes out last, without a total", async () => {
		const out = await collect([[part(1)], [part(3)]]);
		expect(out).toHaveLength(1);
		expect(out[0]?.every(tx => tx.totalAmount === undefined)).toBe(true);
	});
});
