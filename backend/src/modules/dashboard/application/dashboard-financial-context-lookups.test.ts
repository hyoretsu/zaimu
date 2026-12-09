import { expect, test } from "bun:test";
import { dashboardFinancialContext } from "./dashboard-financial-context";
import type { loadDashboardData } from "./load-dashboard-data";

type Loaded = Awaited<ReturnType<typeof loadDashboardData>>;

const today = new Date("2026-10-03T00:00:00");
const from = new Date("2026-10-04T00:00:00");

function wide(accountCount: number, dayCount: number) {
	const accounts = Array.from({ length: accountCount }, (_, index) => ({
		currency: "BRL",
		id: `account-${index}`,
		institutionId: null,
		institutionName: null,
		isPrimary: index === 0,
		name: `Conta ${index}`,
		type: "CHECKING",
	}));
	const balanceRows = [];
	const expected = new Map<string, number>();
	for (let day = 0; day < dayCount; day++) {
		const date = new Date(Date.UTC(2026, 0, 1 + day)).toISOString().slice(0, 10);
		let total = 0;
		for (const [index, account] of accounts.entries()) {
			const balance = (day + 1) * (index + 1);
			total += balance;
			balanceRows.push({ accountId: account.id, balance, date });
		}
		expected.set(date, total);
	}
	const data = {
		accounts,
		balanceRows,
		cards: [],
		debts: [],
		flows: [],
		forecastTransactions: [],
		linkedTransactions: [],
		loanPayments: [],
		projectedStatements: [],
		projectedYields: null,
		recurrences: [],
		recurring: [],
		salaries: [],
		statements: [],
		subscriptions: [],
	} as unknown as Loaded;
	return { data, expected };
}

test("balances over many accounts and dates match the per-date totals", () => {
	const { data, expected } = wide(40, 200);
	const end = new Date("2026-10-04T12:00:00");
	const context = dashboardFinancialContext(data, { end, start: from }, today, from, end);
	for (const [date, total] of expected) {
		expect(context.balanceAt(new Date(`${date}T12:00:00`))).toBe(total);
		expect(context.balanceBreakdownAt(new Date(`${date}T12:00:00`)).accountBalance).toBe(total);
	}
	// Dates without a stored balance fall back to the current balance.
	const current = expected.get("2026-10-03") ?? 0;
	expect(context.balanceAt(new Date("2027-06-01T12:00:00"))).toBe(current);
});
