import { describe, expect, test } from "bun:test";
import type { RecurrenceDefinition } from "@zaimu/finance/recurrence";
import { type DashboardCard, type DashboardDataRow, replayDashboardStatements } from "./load-dashboard-data";

const card = (id: string): DashboardCard => ({
	creditLimit: 1_000,
	dueDay: 10,
	excludeFromTotals: false,
	financialAccountId: `account-${id}`,
	id,
	ignoreStatementsBefore: null,
	institutionId: null,
	institutionName: null,
	name: id,
	refundPolicy: null,
	statementDay: 1,
	workingDueDate: false,
});

test("dashboard invoice forecasts retain the institution installment policy", () => {
	const subscription: RecurrenceDefinition = {
		amount: 218.33,
		createdAt: "2026-10-01",
		creditCardId: "card-a",
		dayOfMonth: 10,
		endDate: "2026-10-31",
		id: "subscription",
		installments: 12,
		interval: 1,
		isActive: true,
		materializedThrough: "2026-09-30",
		movement: "CARD_PURCHASE",
		name: "Assinatura",
		startDate: "2026-10-01",
		unit: "MONTH",
		updatedAt: "2026-10-01",
		userId: "user-1",
	};
	const concentrated = replayDashboardStatements(
		"user-1",
		[{ ...card("card-a"), installmentRemainderOnFirst: true }],
		[],
		"2026-10-01",
		[subscription],
		"2027-10-31",
	);
	expect(concentrated.map(statement => Math.round(statement.totalAmount * 100))).toEqual([
		1824,
		...Array<number>(11).fill(1819),
	]);
	const distributed = replayDashboardStatements(
		"user-1",
		[card("card-a")],
		[],
		"2026-10-01",
		[subscription],
		"2027-10-31",
	);
	expect(distributed.map(statement => Math.round(statement.totalAmount * 100))).toEqual([
		...Array<number>(5).fill(1820),
		...Array<number>(7).fill(1819),
	]);
});

test("dashboard forecasts honor inclusive institution closing day", () => {
	const subscription: RecurrenceDefinition = {
		amount: 100,
		createdAt: "2026-10-01",
		creditCardId: "card-a",
		dayOfMonth: 20,
		endDate: "2026-10-31",
		id: "closing-subscription",
		installments: 1,
		interval: 1,
		isActive: true,
		materializedThrough: "2026-09-30",
		movement: "CARD_PURCHASE",
		name: "Assinatura",
		startDate: "2026-10-01",
		unit: "MONTH",
		updatedAt: "2026-10-01",
		userId: "user-1",
	};
	for (const inclusive of [false, true]) {
		const statements = replayDashboardStatements(
			"user-1",
			[{ ...card("card-a"), dueDay: 28, statementClosingInclusive: inclusive, statementDay: 20 }],
			[],
			"2026-10-01",
			[subscription],
			"2026-11-30",
		);
		expect(
			statements
				.find(statement => statement.totalAmount === 100)
				?.statementDate.toISOString()
				.slice(0, 10),
		).toBe(inclusive ? "2026-10-20" : "2026-11-20");
	}
});

const creditRows = (cardId: string, amount: number): DashboardDataRow[] => {
	const purchaseId = `purchase-${cardId}`;
	const statementId = `statement-${cardId}`;
	return [
		{
			data: {
				categoryId: null,
				createdAt: "2026-01-10T12:00:00.000Z",
				creditCardId: cardId,
				description: "Compra",
				id: purchaseId,
				importedNumbers: [],
				installmentAmounts: [amount],
				purchaseDate: "2026-01-10",
				statementDates: [{ dueDate: "2026-02-10", statementDate: "2026-02-01" }],
				storeName: null,
				subscriptionOccurrenceDate: null,
				totalAmount: amount,
				updatedAt: "2026-01-10T12:00:00.000Z",
			},
			kind: "purchase",
		},
		{
			data: {
				amount,
				creditCardId: cardId,
				hasImportedAmount: false,
				id: purchaseId,
				isSettled: false,
				number: 1,
				occurrenceDate: "2026-01-10",
				purchaseId,
				settledByPurchaseId: null,
				statementId,
			},
			kind: "installment",
		},
		{
			data: {
				creditCardId: cardId,
				dueDate: "2026-02-10",
				id: statementId,
				isFullySynced: true,
				isPaid: false,
				paidAmount: 0,
				statementDate: "2026-02-01",
				totalAmount: amount,
			},
			kind: "statement",
		},
	];
};

describe("replayDashboardStatements", () => {
	test("replays all cards from one batched result without mixing their ledgers", () => {
		const statements = replayDashboardStatements(
			"user-1",
			[card("card-a"), card("card-b")],
			[...creditRows("card-a", 100), ...creditRows("card-b", 250)],
			"2026-01-20",
		);

		expect(statements).toHaveLength(2);
		expect(
			statements.map(statement => ({
				balanceAmount: (statement as typeof statement & { balanceAmount: number }).balanceAmount,
				creditCardId: statement.creditCardId,
			})),
		).toEqual([
			{ balanceAmount: 100, creditCardId: "card-a" },
			{ balanceAmount: 250, creditCardId: "card-b" },
		]);
	});
});

import { loadDashboardRows } from "./load-dashboard-data";

test("comparison loads only chart data and requested balance dates", async () => {
	const queries: Array<{ sql: string; values?: unknown[] }> = [];
	const query = async <Row extends Record<string, unknown>>(
		sql: string,
		values?: unknown[],
	): Promise<Row[]> => {
		queries.push({ sql, values });
		return [];
	};
	const date = new Date("2026-10-03T12:00:00");
	const result = await loadDashboardRows(
		query,
		"chart-user",
		{
			balanceDates: [date],
			comparisonEnd: date,
			comparisonStart: date,
			periodEnd: date,
			periodStart: date,
			projectionStart: date,
			today: date,
		},
		true,
	);
	expect(queries).toHaveLength(4);
	expect(queries[0]!.sql).not.toContain('"DebtPerson"');
	expect(queries[0]!.sql).not.toContain('"DebtEvent"');
	expect(queries[2]!.sql).not.toContain("forecastTransaction");
	expect(queries[2]!.sql).not.toContain("activityDate");
	expect(queries[2]!.values).toHaveLength(5);
	expect(queries[2]!.values?.[4]).toEqual(["chart-user"]);
	expect(queries[3]!.values).toEqual(["chart-user", ["2026-10-03"]]);
	expect(result.debts).toEqual([]);
	expect(result.forecastTransactions).toEqual([]);
	expect(result.activityDates).toEqual([]);
});

test("future comparisons load full starting month to reconcile budgets and intervening commitments", async () => {
	const queries: Array<{ sql: string; values?: unknown[] }> = [];
	await loadDashboardRows(
		async <Row extends Record<string, unknown>>(sql: string, values?: unknown[]): Promise<Row[]> => {
			queries.push({ sql, values });
			return [];
		},
		"chart-user",
		{
			balanceDates: [],
			comparisonEnd: new Date("2027-01-31T12:00:00"),
			comparisonStart: new Date("2027-01-01T12:00:00"),
			periodEnd: new Date("2027-01-31T12:00:00"),
			periodStart: new Date("2027-01-01T12:00:00"),
			projectionStart: new Date("2026-10-05T12:00:00"),
			today: new Date("2026-10-04T12:00:00"),
		},
		true,
	);
	expect(queries[2]!.values?.[1]).toBe("2026-10-01");
});

test("recurring card payments use purchase composition instead of full payment amount", async () => {
	const rows = creditRows("card-a", 100);
	rows.push({
		data: { amount: 100, creditCardId: "card-a", date: "2026-02-10", id: "payment-a" },
		kind: "payment",
	});
	let queryIndex = 0;
	const result = await loadDashboardRows(
		async <Row extends Record<string, unknown>>(): Promise<Row[]> => {
			const queryRows = [
				[{ data: card("card-a"), kind: "card" }, ...rows],
				[],
				[
					{
						data: {
							amount: 100,
							cardPayment: true,
							date: "2026-02-10",
							id: "payment-a",
							recurring: true,
							type: "EXPENSE",
						},
						kind: "flow",
					},
				],
				[],
			][queryIndex++]!;
			return queryRows as unknown as Row[];
		},
		"chart-user",
		{
			balanceDates: [],
			comparisonEnd: new Date("2026-02-28T12:00:00"),
			comparisonStart: new Date("2026-02-01T12:00:00"),
			periodEnd: new Date("2026-02-28T12:00:00"),
			periodStart: new Date("2026-02-01T12:00:00"),
			projectionStart: new Date("2026-02-21T12:00:00"),
			today: new Date("2026-02-20T12:00:00"),
		},
		true,
	);
	expect(result.flows[0]!.recurringAmount).toBe(0);
});

test("dashboard replays edited same-currency payments without stale hidden amounts", () => {
	const rows = creditRows("card-a", 1863.01);
	rows.push({
		data: {
			amount: 1863.01,
			bookingCurrency: "BRL",
			creditCardId: "card-a",
			date: "2026-02-10",
			id: "payment-a",
			paymentAmount: 1434.35,
		},
		kind: "payment",
	});
	const statements = replayDashboardStatements("user-1", [card("card-a")], rows, "2026-02-15");
	expect(statements.find(statement => statement.id === "statement-card-a")).toMatchObject({
		balanceAmount: 0,
		isPaid: true,
		paidAmount: 1863.01,
	});
});
