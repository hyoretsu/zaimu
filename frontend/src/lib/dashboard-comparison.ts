import { decimalToUnits } from "@zaimu/finance/asset-amount";
import { forecastCardPayments, recurringCardPaymentAmounts } from "@zaimu/finance/card-forecast";
import { comparisonDuration, comparisonIntervals } from "@zaimu/finance/comparison-periods";
import { creditBookRewards, replayCreditBook } from "@zaimu/finance/credit-book";
import { dailyForecast, forecastBreakdown, type ForecastMovement } from "@zaimu/finance/daily-forecast";
import { isCryptoAsset } from "@zaimu/finance/money";
import {
	type BudgetCommitment,
	matchesBudgetCommitment,
	monthEnd,
	monthlyBudgetMovements,
	monthlyBudgetSummary,
} from "@zaimu/finance/monthly-budget";
import { getYieldSettings, projectedNetYield, type ReferenceRateType } from "@zaimu/finance/projected-yield";
import {
	processedRecurrencePeriods,
	recurrenceDates,
	recurrenceNeedsConfiguration,
	recurrencePeriodStart,
} from "@zaimu/finance/recurrence";
import { pendingRecurrenceDates, projectRecurrenceCreditBook } from "@zaimu/finance/recurrence-projection";
import { addDays, format, startOfDay } from "date-fns";
import { assetsByCode, fiatAssets, primaryCurrency } from "./account-assets";
import type { DashboardPeriod, FinancialAccountYield } from "./api";
import { activeCurrency } from "./currency-context";
import { valueAssetPosition } from "./currency-conversion";
import { GuestConversionUnavailable, guestDashboardCurrencyContext } from "./dashboard-currency-context";
import { dataService } from "./dataService";
import {
	calculateFinancialAccountBalances,
	calculateFinancialAccountYieldEntries,
} from "./financial-account";
import { loanAccountMovements } from "./loan-account-movements";
import {
	localAccounts,
	localCreditBooks,
	localLoanPayments,
	localMeta,
	localRecurrenceOccurrences,
	localTransactions,
	readLocalCreditBook,
} from "./localStorage";
import { monthlyBudgetService } from "./monthly-budget-service";
import { refreshReferenceRateAverages } from "./reference-rate-averages";
import { accountCalendarCovered, cachedYieldCalendar, holidayDatesForAccount } from "./yield-calendar";

export interface DashboardComparisonParameters {
	excludeYields?: boolean;
	endDate: string;
	periodsAfter: number;
	periodsBefore: number;
	startDate: string;
}

export async function getGuestDashboardFinancialContext(
	parameters: DashboardComparisonParameters,
	projectionThrough?: string,
	planner = false,
) {
	const [
		accountRows,
		listedTransactions,
		recurrences,
		cards,
		bookRows,
		paymentRows,
		occurrenceRows,
		holidays,
		yields,
		budgets,
	] = await Promise.all([
		localAccounts.getAll(),
		dataService.transactions.getAll(),
		dataService.recurrences.getAll(),
		dataService.creditCards.getAll(),
		localCreditBooks.getAll(),
		localLoanPayments.getAll(),
		localRecurrenceOccurrences.getAll(),
		Promise.resolve(cachedYieldCalendar()),
		localMeta.get("financial-account-yields"),
		monthlyBudgetService.getAll(),
	]);
	// One shared read for every card's payments instead of one per card.
	const rawTransactionRows = cards.length ? await localTransactions.getAll() : [];
	// The listing also contains card purchases; their cash effect belongs to statement payments.
	const transactions = listedTransactions.filter(row => row.source !== "CREDIT_CARD");
	const key = (date: Date) => format(date, "yyyy-MM-dd");
	const start = new Date(`${parameters.startDate}T00:00:00`);
	const end = new Date(`${parameters.endDate}T00:00:00`);
	const periods = comparisonIntervals(start, { ...comparisonDuration(start, end), ...parameters });
	const through = new Date(
		Math.max(
			periods.at(-1)!.end.getTime(),
			projectionThrough ? new Date(`${projectionThrough}T23:59:59`).getTime() : 0,
			new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0, 23, 59, 59).getTime(),
		),
	);
	const today = startOfDay(
		planner && parameters.startDate ? new Date(`${parameters.startDate}T12:00:00`) : new Date(),
	);
	const projectionStart = addDays(today, 1);
	const occurrences = occurrenceRows.map(row => row.data);
	const linked = new Set([
		...occurrences.map(row => `${row.recurrenceId}:${row.date}`),
		...transactions
			.filter(row => row.recurrenceId)
			.map(row => `${row.recurrenceId}:${row.recurrenceOccurrenceDate ?? row.date.slice(0, 10)}`),
	]);
	const accounts = accountRows.filter(row => !row.data.isHidden).map(row => row.data);
	const historicalAccountsAt = (date: Date) =>
		calculateFinancialAccountBalances(
			accounts,
			[...transactions, ...loanAccountMovements(paymentRows.map(row => row.data))],
			bookRows.flatMap(row => creditBookRewards(row.data)),
			holidays,
			date,
			(yields as FinancialAccountYield[] | null) ?? [],
		);
	// Native quantities are valued before entering the numeric fiat forecasting engine.
	const valueAccounts = async (date: Date) =>
		(
			await Promise.all(
				historicalAccountsAt(date).map(async account =>
					Promise.all(
						assetsByCode(account.assets).map(async asset => ({
							...account,
							balance: isCryptoAsset(asset.assetCode)
								? await valueAssetPosition(
										{ amount: asset.balance, currency: asset.assetCode },
										activeCurrency(),
										key(date),
									)
								: Number(asset.balance),
							currency: isCryptoAsset(asset.assetCode) ? activeCurrency() : asset.assetCode,
							id:
								asset.assetCode === account.yieldCurrency
									? account.id
									: `${account.id}:${asset.assetCode}`,
							// Yield settings apply to every fiat holding; lots are tracked for the primary one.
							yieldFixedRate: isCryptoAsset(asset.assetCode) ? null : account.yieldFixedRate,
							yieldLots: asset.assetCode === account.yieldCurrency ? account.yieldLots : [],
							yieldReferenceType: isCryptoAsset(asset.assetCode)
								? null
								: account.yieldReferenceType,
						})),
					),
				),
			)
		).flat();
	const positionId = (id: string | null | undefined, code: string) => {
		if (!id || !accounts.some(account => account.id === id)) return id;
		return accounts.find(account => account.id === id)?.yieldCurrency === code ? id : `${id}:${code}`;
	};
	const current = await valueAccounts(today);
	const currency = activeCurrency();
	const pendingRecurrences = recurrences.filter(
		row => row.amount && pendingRecurrenceDates(row, key(projectionStart), key(through), linked).length,
	);
	const futureTransactions = transactions.filter(
		row => row.amount && row.date.slice(0, 10) > key(today) && row.date.slice(0, 10) <= key(through),
	);
	const futurePayments = (planner ? [] : paymentRows).filter(
		row =>
			!row.data.paidDate &&
			row.data.totalPaid &&
			row.data.dueDate > key(today) &&
			row.data.dueDate <= key(through),
	);
	const futureCardBooks = bookRows.filter(
		row => forecastCardPayments(row.data, key(projectionStart), key(through)).length > 0,
	);
	const forecastCurrencies = [
		...bookRows
			.filter(({ data: book }) =>
				replayCreditBook(book, key(today)).statements.some(statement => {
					const month = statement.dueDate.slice(0, 7);
					return (
						statement.balanceAmount > 0 &&
						statement.dueDate.slice(0, 10) <= key(today) &&
						monthEnd(month) > key(today) &&
						monthEnd(month) <= key(through) &&
						budgets.some(
							budget =>
								budget.source === "STATEMENTS" &&
								budget.startMonth <= month &&
								(!budget.endMonth || budget.endMonth >= month),
						)
					);
				}),
			)
			.map(row => row.data.card.currency ?? "BRL"),
		...budgets
			.filter(
				row =>
					row.startMonth <= key(through).slice(0, 7) &&
					(!row.endMonth || row.endMonth >= key(today).slice(0, 7)),
			)
			.map(row => row.currency),
		...current.filter(row => row.balance).map(row => row.currency ?? "BRL"),
		...pendingRecurrences.flatMap(row => [
			row.currency ?? "BRL",
			...accounts
				.filter(account =>
					[row.originFinancialAccountId, row.destinationFinancialAccountId].includes(account.id),
				)
				.flatMap(account => {
					const code = primaryCurrency(account);
					return code ? [code] : [];
				}),
			...cards.filter(card => card.id === row.creditCardId).map(card => card.currency ?? "BRL"),
		]),
		...futureCardBooks.map(row => row.data.card.currency ?? "BRL"),
		...futurePayments.map(row => row.data.currency ?? "BRL"),
		...futureTransactions.flatMap(row => [
			row.bookingCurrency ?? "BRL",
			...accounts
				.filter(account =>
					[row.originFinancialAccountId, row.destinationFinancialAccountId].includes(account.id),
				)
				.flatMap(account => {
					const code = primaryCurrency(account);
					return code ? [code] : [];
				}),
		]),
	];
	if (
		pendingRecurrences.some(row => row.movement !== "CARD_PURCHASE") ||
		futureTransactions.length ||
		futurePayments.length ||
		futureCardBooks.length ||
		budgets.length
	)
		forecastCurrencies.push(
			primaryCurrency(accounts.find(row => row.isPrimary)) ??
				primaryCurrency(accounts.find(row => row.type === "CHECKING" || row.type === "CASH")) ??
				currency,
		);
	const forecastMoney = await guestDashboardCurrencyContext({
		currency,
		forecastCurrencies: forecastCurrencies.filter(code => !isCryptoAsset(code)),
		forecasting: through > today,
		nativeCurrencies: [],
		positions: [],
		reference: key(today),
	});
	const projectedBooks = await Promise.all(
		cards.map(async card =>
			projectRecurrenceCreditBook(
				await readLocalCreditBook(card.id, undefined, rawTransactionRows),
				forecastMoney.consolidation.forecastAvailable
					? recurrences
					: recurrences.filter(row => (row.currency ?? "BRL") === (card.currency ?? "BRL")),
				key(projectionStart),
				key(through),
				occurrences,
				(amount, source, target, date) =>
					(amount * forecastMoney.factor(source, date)) / forecastMoney.factor(target, date),
			),
		),
	);
	const projectedRecurringPayments = new Map(
		projectedBooks.flatMap(book => [...recurringCardPaymentAmounts(book)]),
	);
	const projected: Array<
		Omit<ForecastMovement, "date"> & {
			date: Date;
			description?: string | null;
			tagIds?: readonly string[];
			yieldIncome?: boolean;
		}
	> = [];
	for (const recurrence of recurrences) {
		const periods = processedRecurrencePeriods(recurrence, linked);
		if (
			!recurrence.isActive ||
			recurrenceNeedsConfiguration(recurrence) ||
			recurrence.movement === "CARD_PURCHASE"
		)
			continue;
		for (const date of recurrenceDates(recurrence, key(projectionStart), key(through))) {
			if (!periods.has(recurrencePeriodStart(recurrence.unit, date)))
				projected.push({
					amount: recurrence.amount,
					cardPayment: recurrence.movement === "CARD_PAYMENT",
					currency: recurrence.currency ?? "BRL",
					date: new Date(`${date}T12:00:00`),
					description: recurrence.name,
					destinationAccountId: recurrence.destinationFinancialAccountId,
					originAccountId: recurrence.originFinancialAccountId,
					recurring: true,
					tagIds: recurrence.tagIds,
					...(recurrence.movement === "CARD_PAYMENT"
						? {
								recurringAmount:
									projectedRecurringPayments.get(`forecast:${recurrence.id}:${date}`) ?? 0,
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
	}
	const statements = projectedBooks.flatMap(book =>
		forecastCardPayments(book, key(projectionStart), key(through)),
	);
	for (const statement of statements) {
		const date = new Date(`${statement.dueDate.slice(0, 10)}T12:00:00`);
		if (date >= projectionStart && date <= through && statement.balanceAmount > 0)
			projected.push({
				amount: statement.balanceAmount,
				cardPayment: true,
				currency: cards.find(card => card.id === statement.creditCardId)?.currency ?? "BRL",
				date,
				originAccountId:
					cards.find(card => card.id === statement.creditCardId)?.paymentAccountId ??
					accounts.find(
						account =>
							account.isDefaultForStatements &&
							!account.isHidden &&
							["CHECKING", "CASH", "SAVINGS", "INVESTMENT"].includes(account.type),
					)?.id ??
					accounts.find(
						account =>
							account.isPrimary &&
							!account.isHidden &&
							["CHECKING", "CASH"].includes(account.type),
					)?.id,
				recurringAmount: statement.recurringAmount,
				type: "EXPENSE",
			});
	}
	for (const { data: payment } of planner ? [] : paymentRows) {
		const date = new Date(`${payment.dueDate.slice(0, 10)}T12:00:00`);
		if (!payment.paidDate && date >= projectionStart && date <= through)
			projected.push({
				amount: payment.totalPaid,
				currency: payment.currency ?? "BRL",
				date,
				type: "EXPENSE",
			});
	}
	const rateResult = await refreshReferenceRateAverages();
	const averages: Partial<Record<ReferenceRateType, number>> = {};
	for (const type of ["CDI", "SELIC", "IPCA", "TR"] as const)
		if (rateResult?.averages[type] != null) averages[type] = rateResult.averages[type];
	const yieldHolidays = (account: { countryCode?: string | null; currency?: string }) =>
		new Set(holidayDatesForAccount(holidays, account));
	let yieldCoverageAvailable = true;
	const yieldAccounts = new Map(
		accounts.map(account => [
			account.id,
			{ ...account, institutionYieldPolicies: account.institution?.yieldPolicies },
		]),
	);

	for (const account of yieldAccounts.values()) {
		if (
			account.type !== "CHECKING" &&
			account.type !== "SAVINGS" &&
			!account.yieldReferenceType &&
			account.yieldFixedRate == null
		)
			continue;
		if (!accountCalendarCovered(holidays, account, projectionStart, through))
			yieldCoverageAvailable = false;
		for (let date = projectionStart; date <= through; date = addDays(date, 1)) {
			if (!getYieldSettings(account, key(date))) yieldCoverageAvailable = false;
		}
	}

	const recurringPayments = new Map(bookRows.flatMap(row => [...recurringCardPaymentAmounts(row.data)]));
	const nativeMovements: Array<
		Omit<ForecastMovement, "date" | "amount"> & {
			amount: string | number;
			date: Date;
			description?: string | null;
			tagIds?: readonly string[];
			yieldIncome?: boolean;
		}
	> = [
		...loanAccountMovements(paymentRows.map(row => row.data)).map(row => ({
			amount: row.amount,
			currency: row.bookingCurrency,
			date: new Date(`${row.date.slice(0, 10)}T12:00:00`),
			destinationAccountId: row.destinationFinancialAccountId,
			originAccountId: row.originFinancialAccountId,
			type: row.type as "INCOME" | "EXPENSE",
		})),
		...(await Promise.all(
			transactions
				.filter(item => item.type !== "REFUND")
				.map(async item => ({
					...item,
					cardPayment: Boolean(item.paymentCreditCardId),
					currency:
						item.bookingCurrency ??
						primaryCurrency(
							accounts.find(
								account =>
									account.id ===
									(item.type === "INCOME"
										? item.destinationFinancialAccountId
										: item.originFinancialAccountId),
							),
						) ??
						"BRL",
					date: new Date(`${item.date.slice(0, 10)}T12:00:00`),
					destinationAccountId: positionId(
						item.destinationFinancialAccountId,
						item.destinationCurrency ?? item.bookingCurrency ?? "BRL",
					),
					destinationAmount:
						item.destinationAmount == null
							? null
							: isCryptoAsset(item.destinationCurrency ?? item.bookingCurrency ?? "BRL")
								? await valueAssetPosition(
										{
											amount: String(item.destinationAmount),
											currency:
												item.destinationCurrency ?? item.bookingCurrency ?? "BRL",
										},
										currency,
										item.date.slice(0, 10) > key(today)
											? key(today)
											: item.date.slice(0, 10),
									)
								: Number(item.destinationAmount),
					originAccountId: item.originFinancialAccountId,
					recurring: Boolean(item.recurrenceId),
					recurringAmount: recurringPayments.get(item.id),
					tagIds: item.tags?.map(tag => tag.id),
					type: item.type as "INCOME" | "EXPENSE" | "TRANSFER",
				})),
		)),
		...projected,
		...bookRows
			.flatMap(row => creditBookRewards(row.data))
			.filter(reward =>
				accounts.some(
					account =>
						account.id === reward.cashbackAccountId &&
						account.type !== "CREDIT_CARD" &&
						(account.type !== "REWARDS" || account.rewardsAccount?.kind === "CASHBACK"),
				),
			)
			.map(reward => ({
				amount: reward.cashbackAmount ?? "0",
				currency:
					reward.currency ??
					primaryCurrency(accounts.find(account => account.id === reward.cashbackAccountId)) ??
					"BRL",
				date: new Date(`${reward.purchaseDate.slice(0, 10)}T12:00:00`),
				destinationAccountId: reward.cashbackAccountId,
				type: "INCOME" as const,
			})),
		...accounts.flatMap(account =>
			[
				...new Set([
					...(account.yieldCurrency ? [account.yieldCurrency] : []),
					...fiatAssets(account.assets).map(asset => asset.assetCode),
				]),
			].flatMap(currency =>
				calculateFinancialAccountYieldEntries(
					account,
					[...transactions, ...loanAccountMovements(paymentRows.map(row => row.data))],
					holidays,
					today,
					(yields as FinancialAccountYield[] | null) ?? [],
					currency,
				).map(entry => ({
					amount: Number(entry.amount),
					currency,
					date: new Date(`${entry.date}T12:00:00`),
					destinationAccountId:
						currency === account.yieldCurrency ? account.id : `${account.id}:${currency}`,
					type: "INCOME" as const,
					yieldIncome: true,
				})),
			),
		),
	];
	const movements: Array<
		Omit<ForecastMovement, "date"> & {
			date: Date;
			description?: string | null;
			tagIds?: readonly string[];
			yieldIncome?: boolean;
		}
	> = await Promise.all(
		nativeMovements.map(async row => {
			const source = row.currency ?? "BRL";
			if (isCryptoAsset(source)) {
				if (typeof row.amount !== "string") throw new Error("Quantidade crypto exige decimal exato");
				const nativeId = (id: string | null | undefined) => positionId(id, source);
				// Forecasts hold today's observed crypto price constant; historical movements always use their own date.
				return {
					...row,
					amount: await valueAssetPosition(
						{ amount: row.amount, currency: source },
						currency,
						key(row.date) > key(today) ? key(today) : key(row.date),
					),
					currency,
					destinationAccountId: nativeId(row.destinationAccountId),
					originAccountId: nativeId(row.originAccountId),
				};
			}
			return {
				...row,
				amount: Number(row.amount),
				destinationAccountId: positionId(row.destinationAccountId, source),
				originAccountId: positionId(row.originAccountId, source),
			};
		}),
	);
	// Cross-asset fixed fees debit their own native book, independently of the principal.
	for (const transaction of transactions) {
		if (!transaction.originFinancialAccountId) continue;
		const source = transaction.bookingCurrency ?? transaction.currency ?? "BRL";
		for (const fee of transaction.fees ?? []) {
			const assetCode = fee.assetCode ?? source;
			if (assetCode === source || fee.type !== "FIXED") continue;
			const text = String(fee.amount);
			if (isCryptoAsset(assetCode) && typeof fee.amount !== "string")
				throw new Error("Taxa crypto exige decimal exato");
			if (decimalToUnits(text, assetCode) === 0n) continue;
			const day = transaction.date.slice(0, 10);
			movements.push({
				amount: isCryptoAsset(assetCode)
					? await valueAssetPosition(
							{ amount: text, currency: assetCode },
							currency,
							day > key(today) ? key(today) : day,
						)
					: Number(text),
				currency: isCryptoAsset(assetCode) ? currency : assetCode,
				date: new Date(`${day}T12:00:00`),
				originAccountId: positionId(transaction.originFinancialAccountId, assetCode),
				type: "EXPENSE",
			});
		}
	}
	const budgetExtraCommitments: BudgetCommitment[] = [];
	for (const book of projectedBooks)
		for (const statement of replayCreditBook(book, key(today)).statements.filter(
			row => row.dueDate.slice(0, 10) <= key(today) && row.balanceAmount > 0,
		)) {
			const month = statement.dueDate.slice(0, 7);
			if (
				!budgets.some(
					budget =>
						budget.source === "STATEMENTS" &&
						budget.startMonth <= month &&
						(!budget.endMonth || budget.endMonth >= month),
				)
			)
				continue;
			const row = {
				amount: statement.balanceAmount,
				cardPayment: true,
				currency: book.card.currency ?? "BRL",
				date: statement.dueDate.slice(0, 10),
				id: `budget-overdue:${statement.id}`,
				type: "EXPENSE" as const,
			};
			budgetExtraCommitments.push(row);
			const date = new Date(`${monthEnd(month)}T12:00:00`);
			if (
				date >= projectionStart &&
				date <= through &&
				budgets.some(
					budget =>
						budget.source === "STATEMENTS" &&
						budget.startMonth <= month &&
						(!budget.endMonth || budget.endMonth >= month),
				)
			) {
				const movement = { ...row, date };
				projected.push(movement);
				movements.push(movement);
			}
		}
	const positionDates = [
		...new Set([
			key(today),
			key(start),
			key(end),
			...periods.flatMap(row => [key(addDays(row.start, -1)), key(row.end)]),
			...movements.map(row => key(row.date)),
		]),
	];
	const currencies = [
		...current.filter(row => row.balance).map(row => row.currency ?? "BRL"),
		...cards.filter(row => row.creditLimit).map(row => row.currency ?? "BRL"),
		...movements
			.filter(row => row.amount && key(row.date) === key(today))
			.map(row => row.currency ?? "BRL"),
	];
	const budgetCommitments: BudgetCommitment[] = [
		...budgetExtraCommitments,
		...movements.map(row => ({
			...row,
			currency: row.currency ?? "BRL",
			date: key(row.date),
			description: row.description ?? undefined,
		})),
	];
	const budgetPositions = [
		...budgetExtraCommitments.map(row => ({ currency: row.currency, date: row.date })),
		...budgets.flatMap(budget =>
			budgetCommitments
				.filter(
					row =>
						matchesBudgetCommitment(budget, row) &&
						budget.currency !== row.currency &&
						row.date <= key(today) &&
						row.date.slice(0, 7) >= budget.startMonth &&
						(!budget.endMonth || row.date.slice(0, 7) <= budget.endMonth),
				)
				.map(row => ({ currency: budget.currency, date: row.date })),
		),
	];
	const money = await guestDashboardCurrencyContext({
		currency,
		forecastCurrencies: forecastCurrencies.filter(code => !isCryptoAsset(code)),
		forecasting: through > today,
		forecastSnapshot: forecastMoney.forecastSnapshot,
		nativeCurrencies: currencies,
		positions: [
			...budgetPositions,
			...positionDates.flatMap(date =>
				historicalAccountsAt(new Date(`${date}T12:00:00`)).flatMap(account =>
					account.assets
						.filter(asset => !isCryptoAsset(asset.assetCode) && asset.balance !== "0")
						.map(asset => ({ currency: asset.assetCode, date })),
				),
			),
			...movements
				.filter(row => row.amount)
				.map(row => ({
					currency: row.currency ?? "BRL",
					date: key(row.date),
					description: row.description ?? undefined,
				})),
		],
		reference: key(today),
	});
	const budgetConvert = (amount: number, source: string, target: string, date: string) =>
		(amount * money.factor(source, date)) / money.factor(target, date);
	if (money.consolidation.forecastAvailable)
		for (const row of monthlyBudgetMovements({
			budgets,
			commitments: budgetCommitments,
			convert: budgetConvert,
			from: key(projectionStart),
			through: key(through),
		}))
			movements.push({ ...row, date: new Date(`${row.date}T12:00:00`), type: "EXPENSE" });
	const plannerMovements = movements
		.filter(row => key(row.date) > key(today))
		.map(row => ({ ...row, date: key(row.date) }));
	const forecastDays =
		planner || !money.consolidation.forecastAvailable
			? []
			: dailyForecast({
					accounts: current.map(account => ({
						...account,
						balance: account.balance ?? 0,
						type:
							account.type === "REWARDS" && account.rewardsAccount?.kind === "CASHBACK"
								? "CASHBACK"
								: account.type,
					})),
					currency,
					from: key(projectionStart),
					movements: movements
						.filter(item => key(item.date) > key(today))
						.map(item => ({ ...item, date: key(item.date) })),
					netYield: (account, balance, day, ledger) => {
						const settings = yieldAccounts.get(account.id);
						if (
							settings &&
							(settings.type === "CHECKING" ||
								settings.type === "SAVINGS" ||
								settings.yieldReferenceType ||
								settings.yieldFixedRate != null)
						) {
							if (
								!accountCalendarCovered(holidays, settings, projectionStart, through) ||
								!getYieldSettings(settings, day)
							) {
								yieldCoverageAvailable = false;
								return 0;
							}
						}
						return settings
							? projectedNetYield(
									settings,
									balance,
									day,
									averages,
									yieldHolidays(settings),
									ledger,
								)
							: 0;
					},
					primaryAccountId: accounts.find(account => account.isPrimary)?.id,
					rate: money.factor,
					settleYield: (account, amount, day, ledger) => {
						const settings = yieldAccounts.get(account.id);
						ledger.accrueRecordedNet(
							amount,
							settings ? getYieldSettings(settings, day) : undefined,
							day,
						);
					},
					through: key(through),
				});
	for (const day of forecastDays) {
		const originalIncome = movements
			.filter(movement => key(movement.date) === day.date && movement.type === "INCOME")
			.reduce(
				(sum, movement) => sum + money.convert(movement.amount, movement.currency ?? "BRL", day.date),
				0,
			);
		const yieldedIncome = day.income - originalIncome;
		if (yieldedIncome > 0)
			movements.push({
				amount: yieldedIncome,
				currency,
				date: new Date(`${day.date}T12:00:00`),
				type: "INCOME",
				yieldIncome: true,
			});
	}
	const projectedByDate = new Map(forecastDays.map(day => [day.date, day]));
	const historicalValuations = new Map(
		await Promise.all(
			positionDates.map(async day => [day, await valueAccounts(new Date(`${day}T12:00:00`))] as const),
		),
	);
	const balancesAt = (date: Date) =>
		projectedByDate.get(key(date))?.balances ??
		new Map((historicalValuations.get(key(date)) ?? []).map(account => [account.id, account.balance]));
	const balanceAt = (date: Date) => {
		if (key(date) > key(today) && !money.consolidation.forecastAvailable)
			throw new GuestConversionUnavailable(currency, key(date), money.consolidation);
		const forecast = projectedByDate.get(key(date));
		const breakdown =
			forecast ??
			forecastBreakdown(
				current.map(account => ({
					...account,
					balance: account.balance ?? 0,
					type:
						account.type === "REWARDS" && account.rewardsAccount?.kind === "CASHBACK"
							? "CASHBACK"
							: account.type,
				})),
				balancesAt(date),
				0,
				{ currency, rate: source => money.factor(source, key(date)) },
			);
		return {
			accountBalance: breakdown.accountBalance,
			endingBalance: breakdown.totalBalance,
			fixedIncomeBalance: breakdown.fixedIncomeBalance,
			savingsBalance: breakdown.savingsBalance,
			variableIncomeBalance: breakdown.variableIncomeBalance,
		};
	};
	const consolidatedMovements = movements
		.filter(row => money.consolidation.forecastAvailable || key(row.date) <= key(today))
		.map(row => ({
			...row,
			amount: money.convert(row.amount, row.currency ?? "BRL", key(row.date)),
			currency,
			recurringAmount:
				row.recurringAmount == null
					? undefined
					: money.convert(row.recurringAmount, row.currency ?? "BRL", key(row.date)),
		}));
	const buildPeriods = () =>
		periods.map(({ start, end }) => {
			const rows = consolidatedMovements.filter(
				item =>
					item.date >= start &&
					item.date <= end &&
					(!parameters.excludeYields || !item.yieldIncome),
			);
			const income = rows
				.filter(item => item.type === "INCOME")
				.reduce((sum, item) => sum + item.amount, 0);
			const expenses = rows
				.filter(item => item.type === "EXPENSE")
				.reduce((sum, item) => sum + item.amount, 0);
			return {
				...balanceAt(end),
				cardExpenses: rows
					.filter(item => item.type === "EXPENSE" && item.cardPayment)
					.reduce((sum, item) => sum + item.amount, 0),
				endDate: key(end),
				expenses,
				income,
				initialBalance: balanceAt(addDays(start, -1)).endingBalance,
				net: income - expenses,
				recurringCardExpenses: rows
					.filter(item => item.type === "EXPENSE" && item.cardPayment)
					.reduce(
						(sum, item) => sum + (item.recurringAmount ?? (item.recurring ? item.amount : 0)),
						0,
					),
				recurringExpenses: rows
					.filter(item => item.type === "EXPENSE")
					.reduce(
						(sum, item) => sum + (item.recurringAmount ?? (item.recurring ? item.amount : 0)),
						0,
					),
				recurringIncome: rows
					.filter(item => item.type === "INCOME")
					.reduce(
						(sum, item) => sum + (item.recurringAmount ?? (item.recurring ? item.amount : 0)),
						0,
					),
				startDate: key(start),
			};
		});
	return {
		balanceAt,
		balancesAt,
		budgetSummary: (month: string) =>
			monthlyBudgetSummary({ budgets, commitments: budgetCommitments, convert: budgetConvert, month }),
		consolidation: money.consolidation,
		currency,
		money,
		movements: consolidatedMovements,
		get periods() {
			return buildPeriods();
		},
		plannerAccounts: current,
		plannerHolidays: Object.fromEntries(
			[...yieldAccounts.values()].map(account => [account.id, [...yieldHolidays(account)]]),
		),
		plannerMovements,
		plannerYieldAccounts: [...yieldAccounts.values()],
		projectedStatements: statements,
		referenceRatesAvailable: (rateResult?.ready ?? false) && yieldCoverageAvailable,
	};
}
export async function getGuestDashboardComparison(
	parameters: DashboardComparisonParameters,
): Promise<DashboardPeriod[]> {
	return (await getGuestDashboardFinancialContext(parameters)).periods;
}
