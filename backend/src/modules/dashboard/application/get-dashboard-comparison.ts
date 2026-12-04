import { comparisonDuration } from "@zaimu/finance/comparison-periods";
import { businessNow } from "@zaimu/finance/time-zone";
import { addDays, startOfDay } from "date-fns";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { buildComparisonPeriods, dateKey, resolveDashboardRange } from "./dashboard-calculations";
import { type DashboardCurrencyContext, dashboardCurrencyContext } from "./dashboard-currency-context";
import type { DashboardComparisonQuery } from "./dashboard-dtos";
import { dashboardFinancialContext } from "./dashboard-financial-context";
import { loadDashboardData } from "./load-dashboard-data";

export async function getDashboardComparison(
	userId: string,
	query: DashboardComparisonQuery,
	load = loadDashboardData,
	currency?: string,
	view: ViewContext = ownView(userId),
	/** Receives the currency context so callers can judge how long the result stays valid. */
	onCurrencyContext?: (money: DashboardCurrencyContext) => void,
) {
	const today = startOfDay(businessNow());
	const range = resolveDashboardRange(query.startDate, query.endDate, today);
	const options = { ...comparisonDuration(range.start, range.end), ...query };
	const periods = buildComparisonPeriods({ ...options, base: range, initialBalance: 0, transactions: [] });
	const comparisonEnd = new Date(`${periods.at(-1)!.endDate}T23:59:59.999`);
	const projectionStart = addDays(today, 1);
	const loaded = await load(
		userId,
		{
			balanceDates: [
				today,
				addDays(range.start, -1),
				...periods.flatMap(item => [
					addDays(new Date(`${item.startDate}T12:00:00`), -1),
					new Date(`${item.endDate}T12:00:00`),
				]),
			],
			comparisonEnd,
			comparisonStart: new Date(`${periods[0]!.startDate}T00:00:00`),
			periodEnd: range.end,
			periodStart: range.start,
			projectionStart,
			today,
		},
		true,
		view,
	);
	const money = currency
		? await dashboardCurrencyContext(
				loaded,
				currency,
				today,
				comparisonEnd > today,
				undefined,
				dateKey(comparisonEnd),
			)
		: undefined;
	if (money) onCurrencyContext?.(money);
	const { balanceAt, balanceBreakdownAt, comparisonTransactions } = dashboardFinancialContext(
		loaded,
		range,
		today,
		projectionStart,
		comparisonEnd,
		money,
	);
	return buildComparisonPeriods({
		...options,
		base: range,
		initialBalance: balanceAt(addDays(range.start, -1)),
		transactions: query.excludeYields
			? comparisonTransactions.filter(row => !row.yieldIncome)
			: comparisonTransactions,
	}).map(item => ({
		...item,
		endingBalance: balanceAt(new Date(`${item.endDate}T12:00:00`)),
		initialBalance: balanceAt(addDays(new Date(`${item.startDate}T12:00:00`), -1)),
		...balanceBreakdownAt(new Date(`${item.endDate}T12:00:00`)),
	}));
}
