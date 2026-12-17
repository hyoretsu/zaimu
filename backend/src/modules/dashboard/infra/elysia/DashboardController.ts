import { Value } from "@sinclair/typebox/value";
import { dashboardCardForecasts, isCashFlowRecurrence } from "@zaimu/finance/dashboard-forecasts";
import {
	nextRecurrenceDate,
	processedRecurrencePeriods,
	recurrenceNeedsConfiguration,
	recurrencePeriodStart,
} from "@zaimu/finance/recurrence";
import { businessNow } from "@zaimu/finance/time-zone";
import { addDays, startOfDay } from "date-fns";
import Elysia, { t } from "elysia";
import { requireViewContext } from "~/modules/auth/view-context";
import { defaultCurrency } from "~/modules/currencies/application/currency-defaults";
import {
	comparisonRangeEnd,
	dashboardFinancialContext,
	type DashboardForecast,
	dateKey,
	loadDashboardData,
	period,
	projectedCashFlowUntilMonthEnd,
	resolveDashboardRange,
	summarizeMovements,
} from "~/modules/dashboard/application";
import { viewCacheParameters } from "~/modules/sharing/application/shared-scope";
import { distributedCache } from "~/shared/infra/cache";
import {
	dashboardCacheDay,
	dashboardCacheFreshness,
	dashboardInputsSettled,
} from "../../application/dashboard-cache-freshness";
import {
	DashboardConversionUnavailable,
	dashboardCurrencyContext,
} from "../../application/dashboard-currency-context";
import { DashboardReturn } from "../../application/DashboardReturn";

export { DashboardReturn } from "../../application/DashboardReturn";

import { nativeDashboardBooks } from "../../application/native-dashboard-books";
import { DashboardComparisonController } from "./DashboardComparisonController";

const DateQuery = t.Optional(t.String({ format: "date" }));

export const DashboardController = new Elysia({ prefix: "/dashboard" })
	.use(DashboardComparisonController)
	.get(
		"/",
		async ({ query, request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const locationCurrency = request.headers.get("X-Currency");
			// One reading of the business clock feeds both the key and the calculation, so they never disagree.
			const now = businessNow();
			let settled = false;
			const cached = await distributedCache.remember(
				userId,
				"dashboard",
				viewCacheParameters(view, {
					...query,
					businessDay: dashboardCacheDay(now),
					locationCurrency,
					view: "currency-context-v4",
				}),
				async () => {
					const consolidatedCurrency = await defaultCurrency(userId, locationCurrency);
					const today = startOfDay(now);
					const range = resolveDashboardRange(query.startDate, query.endDate, now);
					const comparisonEnd = new Date(
						Math.max(comparisonRangeEnd(range).getTime(), range.end.getTime()),
					);
					const comparisonStart = new Date(Math.min(range.start.getTime(), today.getTime()));
					const projectionStart = addDays(today, 1);
					const loaded = await loadDashboardData(
						userId,
						{
							balanceDates: [today, addDays(range.start, -1), range.end],
							comparisonEnd,
							comparisonStart,
							periodEnd: range.end,
							periodStart: range.start,
							projectionStart,
							today,
						},
						false,
						view,
					);
					let assetConversionError: DashboardConversionUnavailable | undefined;
					const money = await dashboardCurrencyContext(
						loaded,
						consolidatedCurrency,
						today,
						comparisonEnd > today,
						undefined,
						dateKey(comparisonEnd),
					).catch(error => {
						if (!(error instanceof DashboardConversionUnavailable)) throw error;
						assetConversionError = error;
						return {
							assetBalances: new Map<string, number>(),
							collections: [],
							convert: () => {
								throw error;
							},
							currency: consolidatedCurrency,
							factor: () => {
								throw error;
							},
							forecastAvailable: false,
							missing: [],
							nonYieldBalances: new Map<string, number>(),
							publishedDates: {},
						};
					});
					const consolidation = {
						forecastAvailable: money.forecastAvailable,
						histories: money.collections.map(row => ({
							collectionId: row.collectionId,
							coveredDays: row.progress.coveredDays,
							endDate: row.endDate,
							requestedDays: row.progress.requestedDays,
							startDate: row.startDate,
							state: row.progress.state,
						})),
						method: "EXPONENTIAL_90_DAY_HALF_LIFE" as const,
						publishedDates: money.publishedDates,
						unavailable: false,
					};
					settled = dashboardInputsSettled(
						{
							forecastAvailable: money.forecastAvailable,
							historyStates: consolidation.histories.map(history => history.state),
							publishedDates: money.publishedDates,
							unavailable: Boolean(assetConversionError),
						},
						now,
					);
					try {
						if (assetConversionError) throw assetConversionError;
						const { cards, recurrences, loanPayments: payments } = loaded;
						const {
							accountShortfalls,
							linkedTransactionDates,
							comparisonTransactions,
							balancesAtRangeEnd,
							balanceAt,
							balanceBreakdownAt,
						} = dashboardFinancialContext(
							loaded,
							range,
							today,
							projectionStart,
							comparisonEnd,
							money,
						);
						const projectedCashFlow = money.forecastAvailable
							? projectedCashFlowUntilMonthEnd({
									today,
									transactions: comparisonTransactions,
								})
							: null;
						const periodTransactions = comparisonTransactions.filter(
							transaction =>
								transaction.date >= range.start &&
								transaction.date <= range.end &&
								transaction.type !== "TRANSFER",
						);
						const periodTotals = summarizeMovements(periodTransactions);
						const endingBalance = balanceAt(range.end);
						const initialBalance = balanceAt(addDays(range.start, -1));
						const expenses = periodTotals.expenses;
						const income = periodTotals.income;
						const dashboardPeriod = period({
							end: range.end,
							expenses,
							income,
							initialBalance,
							start: range.start,
						});
						dashboardPeriod.endingBalance = endingBalance;
						dashboardPeriod.cardExpenses = periodTotals.cardExpenses;
						dashboardPeriod.recurringCardExpenses = periodTotals.recurringCardExpenses;
						dashboardPeriod.recurringIncome = periodTotals.recurringIncome;
						dashboardPeriod.recurringExpenses = periodTotals.recurringExpenses;
						const balanceBreakdown = balanceBreakdownAt(range.end);
						const forecasts: DashboardForecast[] = [];
						if (money.forecastAvailable) {
							for (const recurrence of recurrences) {
								if (
									recurrenceNeedsConfiguration(recurrence) ||
									!isCashFlowRecurrence(recurrence)
								)
									continue;
								const periods = processedRecurrencePeriods(
									recurrence,
									linkedTransactionDates,
								);
								let date = nextRecurrenceDate(recurrence, dateKey(projectionStart));
								while (date && periods.has(recurrencePeriodStart(recurrence.unit, date)))
									date = nextRecurrenceDate(
										recurrence,
										dateKey(addDays(new Date(`${date}T12:00:00`), 1)),
									);
								if (date)
									forecasts.push({
										access: recurrence.access ?? "OWNER",
										amount: money.convert(
											recurrence.amount,
											recurrence.currency ?? "BRL",
											date,
										),
										date,
										direction: recurrence.movement === "INCOME" ? "INCOME" : "EXPENSE",
										id: `recurrence-${recurrence.id}`,
										name: recurrence.name,
										ownerId: recurrence.ownerId ?? userId,
										type: "RECURRING",
									});
							}
							for (const payment of payments.filter(
								item => !item.paidDate && item.dueDate >= projectionStart,
							)) {
								forecasts.push({
									access: payment.access ?? "OWNER",
									amount: money.convert(
										Number(payment.totalPaid),
										payment.currency ?? "BRL",
										dateKey(payment.dueDate),
									),
									date: dateKey(payment.dueDate),
									direction: "EXPENSE",
									id: `loan-${payment.id}`,
									name: String(payment.lender),
									ownerId: payment.ownerId ?? userId,
									type: "LOAN",
								});
							}
							for (const transaction of loaded.forecastTransactions)
								forecasts.push({
									access: transaction.access ?? "OWNER",
									amount: money.convert(
										Number(transaction.amount),
										transaction.currency ?? "BRL",
										dateKey(transaction.date),
									),
									date: dateKey(transaction.date as Date),
									direction: transaction.type as "EXPENSE" | "INCOME",
									id: `transaction-${transaction.id}`,
									name: String(transaction.description ?? "Movimentação"),
									ownerId: transaction.ownerId ?? userId,
									type: "TRANSACTION",
								});
							forecasts.push(
								...dashboardCardForecasts(
									loaded.projectedStatements.map(statement => ({
										...statement,
										dueDate: dateKey(statement.dueDate),
									})),
									cards,
									dateKey(today),
								).map(({ sourceId, ...row }) => ({
									...row,
									access: cards.find(card => card.id === sourceId)?.access ?? "OWNER",
									amount: money.convert(
										row.amount,
										cards.find(card => card.id === sourceId)?.currency ?? "BRL",
										row.date,
									),
									ownerId: cards.find(card => card.id === sourceId)?.ownerId ?? userId,
								})),
							);
						}
						const nativeBooks = nativeDashboardBooks(
							loaded,
							range.end,
							balancesAtRangeEnd,
							consolidatedCurrency,
						);
						const cardsWithStatements = nativeBooks.creditCards;
						const debtRows = loaded.debts
							.map(person => {
								const balance = money.convert(
									Number(person.balance),
									person.currency ?? "BRL",
									dateKey(today),
								);
								return {
									balance,
									direction: balance >= 0 ? ("OWED" as const) : ("OWES" as const),
									id: person.id,
									name: person.name,
								};
							})
							.filter(person => person.balance !== 0);
						const people = [...Map.groupBy(debtRows, row => row.id)].map(([id, rows]) => {
							const balance = rows.reduce((sum, row) => sum + row.balance, 0);
							return {
								...rows[0]!,
								balance,
								direction: balance >= 0 ? ("OWED" as const) : ("OWES" as const),
								id,
							};
						});
						const owedToMe = people
							.filter(person => person.balance > 0)
							.reduce((sum, person) => sum + person.balance, 0);
						const iOwe = people
							.filter(person => person.balance < 0)
							.reduce((sum, person) => sum + Math.abs(person.balance), 0);
						return {
							...nativeBooks,
							accountShortfalls,
							balanceBreakdown,
							consolidation,
							creditCards: cardsWithStatements,
							currency: consolidatedCurrency,
							debts: { iOwe, net: owedToMe - iOwe, owedToMe, people },
							forecasts: forecasts.toSorted((left, right) =>
								left.date.localeCompare(right.date),
							),
							period: { ...dashboardPeriod, ...balanceBreakdown },
							projectedCashFlowUntilMonthEnd: projectedCashFlow,
							totalAvailableCredit: cardsWithStatements.reduce(
								(sum, card) =>
									sum + money.convert(card.availableLimit, card.currency, dateKey(today)),
								0,
							),
						};
					} catch (error) {
						if (!(error instanceof DashboardConversionUnavailable)) throw error;
						settled = false;
						return {
							...nativeDashboardBooks(loaded, today),
							accountShortfalls: [],
							balanceBreakdown: null,
							consolidation: { ...consolidation, unavailable: true },
							currency: consolidatedCurrency,
							debts: null,
							forecasts: [],
							period: null,
							projectedCashFlowUntilMonthEnd: null,
							totalAvailableCredit: null,
						};
					}
				},
				dashboardCacheFreshness(() => settled),
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return null;
			}
			return Value.Decode(DashboardReturn, cached.value);
		},
		{
			detail: { operationId: "getDashboard", tags: ["Dashboard"] },
			query: t.Object({ endDate: DateQuery, startDate: DateQuery }),
			response: { 200: DashboardReturn, 304: t.Null() },
		},
	);
