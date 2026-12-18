import { describe, expect, it } from "bun:test";
import { accountShortfalls } from "./account-shortfall";

const base = { through: "2026-12-31", today: "2026-12-17" };

describe("accountShortfalls", () => {
	it("nets later inflows: the shortfall is the month-end deficit", () => {
		const [row] = accountShortfalls({
			...base,
			accounts: [{ balance: 100, id: "a" }],
			movements: [
				{ amount: 300, date: "2026-12-20", originAccountId: "a", type: "EXPENSE" },
				{ amount: 150, date: "2026-12-28", destinationAccountId: "a", type: "INCOME" },
			],
		});
		expect(row).toEqual({ accountId: "a", date: "2026-12-20", lowestBalance: -200, shortfall: 50 });
		expect(
			accountShortfalls({
				...base,
				accounts: [{ balance: 100, id: "a" }],
				movements: [
					{ amount: 300, date: "2026-12-20", originAccountId: "a", type: "EXPENSE" },
					{ amount: 250, date: "2026-12-28", destinationAccountId: "a", type: "INCOME" },
				],
			}),
		).toEqual([]);
	});
	it("routes payer-less expenses to the fallback account and ignores past, later and yield rows", () => {
		const rows = accountShortfalls({
			...base,
			accounts: [
				{ balance: 50, id: "a" },
				{ balance: 500, id: "b" },
			],
			fallbackAccountId: "a",
			movements: [
				{ amount: 120.005, date: "2026-12-18", type: "EXPENSE" },
				{ amount: 999, date: "2026-12-17", originAccountId: "b", type: "EXPENSE" },
				{ amount: 999, date: "2027-01-02", originAccountId: "b", type: "EXPENSE" },
				{
					amount: 999,
					date: "2026-12-19",
					destinationAccountId: "b",
					type: "INCOME",
					yieldIncome: true,
				},
			],
		});
		expect(rows).toEqual([
			{ accountId: "a", date: "2026-12-18", lowestBalance: -70.005, shortfall: 70.01 },
		]);
	});
	it("moves cash between tracked accounts on transfers", () => {
		const rows = accountShortfalls({
			...base,
			accounts: [
				{ balance: 0, id: "a" },
				{ balance: 100, id: "b" },
			],
			movements: [
				{
					amount: 80,
					date: "2026-12-18",
					destinationAccountId: "a",
					originAccountId: "b",
					type: "TRANSFER",
				},
				{ amount: 90, date: "2026-12-19", originAccountId: "a", type: "EXPENSE" },
			],
		});
		expect(rows).toEqual([{ accountId: "a", date: "2026-12-19", lowestBalance: -10, shortfall: 10 }]);
	});
});
