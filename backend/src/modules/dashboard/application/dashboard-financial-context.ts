import { accountShortfalls } from "@zaimu/finance/account-shortfall";
import { dailyForecast, forecastBreakdown, type ForecastMovement } from "@zaimu/finance/daily-forecast";
import {
	type BudgetCommitment,
	monthEnd,
	monthlyBudgetMovements,
	monthlyBudgetSummary,
} from "@zaimu/finance/monthly-budget";
import {
	processedRecurrencePeriods,
	recurrenceDates,
	recurrenceNeedsConfiguration,
	recurrencePeriodStart,
} from "@zaimu/finance/recurrence";
import { endOfMonth } from "date-fns";
import { dateKey } from "./dashboard-calculations";
import type { DashboardCurrencyContext } from "./dashboard-currency-context";
import type { loadDashboardData } from "./load-dashboard-data";

function firstById<Row extends { id: string }>(rows: readonly Row[]) {
	const map = new Map<string, Row>();
	for (const row of rows) if (!map.has(row.id)) map.set(row.id, row);
	return map;
}

export function dashboardFinancialContext(
	loaded: Awaited<ReturnType<typeof loadDashboardData>>,
	range: { start: Date; end: Date },
	today: Date,
	projectionStart: Date,
	comparisonEnd: Date,
	money?: DashboardCurrencyContext,
) {
	if (money?.forecastAvailable && loaded.projectStatements)
		loaded.projectedStatements = loaded.projectStatements(
			(amount, source, target, date) =>
				(amount * money.factor(source, date)) / money.factor(target, date),
		);
	const { accounts, recurrences, loanPayments: payments } = loaded;
	// First-match lookups by id, built once instead of scanned per statement/row.
	const cardsById = firstById(loaded.cards);
	const accountsById = firstById(accounts);
	const monetaryAccounts = accounts.filter(
		account => account.type !== "CREDIT_CARD" && account.type !== "REWARDS",
	);

	const normalizedTransactions = loaded.flows.map(transaction => ({
		...transaction,
		amount: Number(transaction.amount),
		date: transaction.date as Date,
		type: transaction.type as "EXPENSE" | "INCOME" | "TRANSFER",
	}));
	const linkedTransactionDates = new Set(
		loaded.linkedTransactions.map(
			transaction => `${transaction.sourceId}:${String(transaction.date).slice(0, 10)}`,
		),
	);
	const projectedMovements: Array<
		Omit<ForecastMovement, "date"> & {
			date: Date;
			description?: string;
			tags?: readonly string[];
			yieldIncome?: boolean;
		}
	> = [];

	for (const recurrence of recurrences) {
		const periods = processedRecurrencePeriods(recurrence, linkedTransactionDates);
		if (recurrenceNeedsConfiguration(recurrence) || recurrence.movement === "CARD_PURCHASE") continue;
		for (const date of recurrenceDates(recurrence, dateKey(projectionStart), dateKey(comparisonEnd)))
			if (!periods.has(recurrencePeriodStart(recurrence.unit, date)))
				projectedMovements.push({
					amount: recurrence.amount,
					cardPayment: recurrence.movement === "CARD_PAYMENT",
					currency: recurrence.currency ?? "BRL",
					date: new Date(`${date}T12:00:00`),
					description: recurrence.name,
					destinationAccountId: recurrence.destinationFinancialAccountId,
					originAccountId: recurrence.originFinancialAccountId,
					recurring: true,
					tags: recurrence.tags,
					...(recurrence.movement === "CARD_PAYMENT"
						? {
								recurringAmount:
									loaded.projectedCardPaymentAmounts?.get(
										`forecast:${recurrence.id}:${date}`,
									) ?? 0,
							}
						: {}),
					type:
						recurrence.movement === "TRANSFER"
							? "TRANSFER"
							: recurrence.movement === "INCOME"
								? "INCOME"
								: "EXPENSE",
				});
	}
	for (const payment of payments.filter(
		item => !item.paidDate && item.dueDate >= projectionStart && item.dueDate <= comparisonEnd,
	))
		projectedMovements.push({
			amount: Number(payment.totalPaid),
			currency: payment.currency ?? "BRL",
			date: payment.dueDate,
			tags: payment.tags,
			type: "EXPENSE",
		});
	for (const statement of loaded.projectedStatements.filter(
		item => item.dueDate >= projectionStart && item.dueDate <= comparisonEnd,
	)) {
		const outstanding = Math.max(0, statement.balanceAmount);
		if (outstanding)
			projectedMovements.push({
				amount: outstanding,
				cardPayment: true,
				currency: cardsById.get(statement.creditCardId)?.currency ?? "BRL",
				date: statement.dueDate,
				originAccountId:
					cardsById.get(statement.creditCardId)?.paymentAccountId ??
					accounts.find(account => account.isDefaultForStatements && !account.isHidden)?.id ??
					accounts.find(account => account.isPrimary && !account.isHidden)?.id,
				recurringAmount: statement.recurringAmount,
				type: "EXPENSE",
			});
	}
	const comparisonTransactions = [...normalizedTransactions, ...projectedMovements];
	const budgetCommitments: BudgetCommitment[] = comparisonTransactions.map(row => ({
		...row,
		currency: row.currency ?? "BRL",
		date: dateKey(row.date),
		description: row.description ?? undefined,
	}));
	for (const statement of loaded.projectedStatements.filter(
		row => row.dueDate <= today && row.balanceAmount > 0,
	)) {
		const month = dateKey(statement.dueDate).slice(0, 7);
		const row = {
			amount: statement.balanceAmount,
			cardPayment: true,
			currency: cardsById.get(statement.creditCardId)?.currency ?? "BRL",
			date: dateKey(statement.dueDate),
			id: `budget-overdue:${statement.id}`,
			type: "EXPENSE" as const,
		};
		budgetCommitments.push(row);
		const date = new Date(`${monthEnd(month)}T12:00:00`);
		if (
			date >= projectionStart &&
			date <= comparisonEnd &&
			loaded.monthlyBudgets?.some(
				budget =>
					budget.source === "STATEMENTS" &&
					budget.startMonth <= month &&
					(!budget.endMonth || budget.endMonth >= month),
			)
		) {
			const movement = { ...row, date };
			projectedMovements.push(movement);
			comparisonTransactions.push(movement);
		}
	}
	const budgetConvert = money
		? (amount: number, source: string, target: string, date: string) =>
				(amount * money.factor(source, date)) / money.factor(target, date)
		: undefined;
	if (!money || money.forecastAvailable)
		for (const movement of monthlyBudgetMovements({
			budgets: loaded.monthlyBudgets ?? [],
			commitments: budgetCommitments,
			convert: budgetConvert,
			from: dateKey(projectionStart),
			through: dateKey(comparisonEnd),
		})) {
			const row = {
				...movement,
				date: new Date(`${movement.date}T12:00:00`),
				type: "EXPENSE" as const,
			};
			projectedMovements.push(row);
			comparisonTransactions.push(row);
		}
	const todayKey = dateKey(today);
	const balanceRowsByDate = Map.groupBy(
		loaded.balanceRows.filter(row => !money || row.date <= todayKey),
		row => row.date,
	);
	const historicalBalances = [...balanceRowsByDate].map(([date, rows]) => ({
		balances: new Map(
			rows.map(row => [
				row.accountId,
				row.assetCode
					? (money?.assetBalances.get(`${row.accountId}:${date}`) ??
						(() => {
							throw new Error("Conversão de ativos indisponível");
						})())
					: Number(row.balance),
			]),
		),
		date: new Date(`${date}T12:00:00`),
	}));
	const rowsCurrency = (accountId: string, _date: string) =>
		accountsById.get(accountId)?.currency ?? money?.currency ?? "BRL";
	// Dates come from a groupBy, so they are unique.
	const historicalBalancesByDate = new Map(
		historicalBalances.map(item => [dateKey(item.date), item.balances]),
	);
	const historicalMonetaryBalances = new Map(
		[...historicalBalancesByDate].map(([key, dateBalances]) => [
			key,
			monetaryAccounts.reduce(
				(sum, account) =>
					sum +
					(money?.convert(dateBalances.get(account.id) ?? 0, rowsCurrency(account.id, key), key) ??
						dateBalances.get(account.id) ??
						0),
				0,
			),
		]),
	);
	const todayBalances = historicalBalancesByDate.get(todayKey) ?? new Map<string, number>();
	const nonYieldBalance = (accountId: string) =>
		money?.nonYieldBalances.get(`${accountId}:${todayKey}`) ?? 0;
	const virtualId = (id: string) => `${id}:non-yield-assets`;
	const forecastAccounts = monetaryAccounts.flatMap(account =>
		[
			{
				...account,
				balance: nonYieldBalance(account.id),
				currency: account.currency ?? money?.currency ?? "BRL",
				id: virtualId(account.id),
				isPrimary: false,
				yieldLots: [],
			},
			{
				...account,
				balance: (todayBalances.get(account.id) ?? 0) - nonYieldBalance(account.id),
				currency: account.currency ?? money?.currency ?? "BRL",
				yieldLots: loaded.projectedYields?.lots.get(account.id) ?? [],
			},
		].filter(position => position.balance !== 0 || position.id === account.id),
	);
	const routeAssetPosition = (id: string | null | undefined, asset: string | undefined) =>
		id && asset && monetaryAccounts.find(account => account.id === id)?.currency !== asset
			? virtualId(id)
			: id;
	const plannerMovements = comparisonTransactions
		.filter(row => dateKey(row.date) > todayKey && !(row.type === "INCOME" && row.yieldIncome))
		// Only the fields the loan planner engine and screen read; descriptions, tags and native amounts stay out.
		.map((row): ForecastMovement => ({
			amount: row.amount,
			currency: row.currency,
			date: dateKey(row.date),
			destinationAccountId: row.destinationAccountId,
			destinationAmount: row.destinationAmount,
			id: row.id,
			originAccountId: row.originAccountId,
			recurring: row.recurring,
			recurringAmount: row.recurringAmount,
			type: row.type,
		}));
	const realAccountIds = new Set(monetaryAccounts.map(account => account.id));
	const forecastDays =
		money && !money.forecastAvailable
			? []
			: dailyForecast({
					accounts: forecastAccounts,
					currency: money?.currency,
					from: dateKey(projectionStart),
					movements: comparisonTransactions
						.filter(movement => dateKey(movement.date) > todayKey)
						.map(movement => ({
							...movement,
							date: dateKey(movement.date),
							destinationAccountId: routeAssetPosition(
								movement.destinationAccountId,
								"destinationCurrency" in movement
									? movement.destinationCurrency
									: "nativeCurrency" in movement
										? movement.nativeCurrency
										: undefined,
							),
							originAccountId: routeAssetPosition(
								movement.originAccountId,
								"nativeCurrency" in movement ? movement.nativeCurrency : undefined,
							),
						})),
					netYield: (account, balance, date, ledger) =>
						realAccountIds.has(account.id)
							? (loaded.projectedYields?.netYield(account, balance, date, ledger) ?? 0)
							: 0,
					primaryAccountId: accounts.find(account => account.isPrimary)?.id,
					rate: money?.factor,
					settleYield: (account, amount, date, ledger) => {
						if (realAccountIds.has(account.id))
							loaded.projectedYields?.settleYield(account, amount, date, ledger);
					},
					through: dateKey(comparisonEnd),
				});
	for (const day of forecastDays) {
		for (const account of monetaryAccounts) {
			const id = virtualId(account.id);
			day.balances.set(account.id, (day.balances.get(account.id) ?? 0) + (day.balances.get(id) ?? 0));
			day.balances.delete(id);
		}
	}
	const incomeByDate = new Map<string, number>();
	for (const movement of comparisonTransactions)
		if (movement.type === "INCOME") {
			const key = dateKey(movement.date);
			incomeByDate.set(
				key,
				(incomeByDate.get(key) ?? 0) +
					(money?.convert(movement.amount, movement.currency ?? "BRL", key) ?? movement.amount),
			);
		}
	for (const day of forecastDays) {
		const originalIncome = incomeByDate.get(day.date) ?? 0;
		const yieldedIncome = day.income - originalIncome;
		if (yieldedIncome > 0)
			projectedMovements.push({
				amount: yieldedIncome,
				currency: money?.currency,
				date: new Date(`${day.date}T12:00:00`),
				type: "INCOME",
				yieldIncome: true,
			});
		if (yieldedIncome > 0) comparisonTransactions.push(projectedMovements.at(-1)!);
	}
	const forecastByDate = new Map(forecastDays.map(day => [day.date, day]));
	const balancesAtRangeEnd =
		forecastByDate.get(dateKey(range.end))?.balances ??
		historicalBalancesByDate.get(dateKey(range.end)) ??
		todayBalances;
	const currentBalance = historicalMonetaryBalances.get(todayKey) ?? 0;
	const balanceAt = (date: Date) => {
		if (money && dateKey(date) > todayKey && !money.forecastAvailable)
			money.factor(
				monetaryAccounts.find(account => account.currency !== money.currency)?.currency ?? "BRL",
				dateKey(date),
			);
		return (
			forecastByDate.get(dateKey(date))?.totalBalance ??
			historicalMonetaryBalances.get(dateKey(date)) ??
			currentBalance
		);
	};
	const balanceBreakdownAt = (date: Date) => {
		const key = dateKey(date);
		const projected = forecastByDate.get(key);
		if (projected)
			return {
				accountBalance: projected.accountBalance,
				fixedIncomeBalance: projected.fixedIncomeBalance,
				savingsBalance: projected.savingsBalance,
				variableIncomeBalance: projected.variableIncomeBalance,
			};
		const balances = historicalBalancesByDate.get(key) ?? todayBalances;
		const { totalBalance: _, ...breakdown } = forecastBreakdown(
			forecastAccounts,
			balances,
			0,
			money ? { currency: money.currency, rate: source => money.factor(source, key) } : undefined,
		);
		return breakdown;
	};
	const monthEndKey = dateKey(endOfMonth(today));
	const shortfalls =
		money && !money.forecastAvailable
			? []
			: accountShortfalls({
					accounts: monetaryAccounts
						.filter(account =>
							["CASH", "CHECKING", "INVESTMENT", "SAVINGS"].includes(account.type),
						)
						.map(account => ({
							balance:
								money?.convert(
									todayBalances.get(account.id) ?? 0,
									rowsCurrency(account.id, todayKey),
									todayKey,
								) ??
								todayBalances.get(account.id) ??
								0,
							id: account.id,
						})),
					fallbackAccountId: accounts.find(account => account.isPrimary && !account.isHidden)?.id,
					movements: comparisonTransactions.map(row => ({
						amount: row.amount,
						date: dateKey(row.date),
						destinationAccountId: row.destinationAccountId,
						id: row.id,
						originAccountId: row.originAccountId,
						type: row.type,
						yieldIncome: row.yieldIncome,
					})),
					through: monthEndKey,
					today: todayKey,
				});
	return {
		accountShortfalls: shortfalls,
		balanceAt,
		balanceBreakdownAt,
		balancesAtRangeEnd,
		budgetSummary: (month: string) =>
			monthlyBudgetSummary({
				budgets: loaded.monthlyBudgets ?? [],
				commitments: budgetCommitments,
				convert: budgetConvert,
				month,
			}),
		comparisonTransactions: money
			? comparisonTransactions
					.filter(row => money.forecastAvailable || dateKey(row.date) <= todayKey)
					.map(row => ({
						...row,
						amount: money.convert(row.amount, row.currency ?? "BRL", dateKey(row.date)),
						currency: money.currency,
						recurringAmount:
							row.recurringAmount == null
								? undefined
								: money.convert(
										row.recurringAmount,
										row.currency ?? "BRL",
										dateKey(row.date),
									),
					}))
			: comparisonTransactions,
		forecastAccounts,
		linkedTransactionDates,
		monetaryAccounts,
		plannerMovements,
	};
}
