import type { CreditBook } from "@zaimu/finance/credit-book";
import type { MonthlyBudget } from "@zaimu/finance/monthly-budget";
import type { RecurrenceMoneyConverter } from "@zaimu/finance/recurrence-projection";
import { max, min } from "date-fns";
import { cashbackReversalsSql } from "~/modules/accounts/application/cashback-reversals-sql";
import { workingDueDateSql } from "~/modules/accounts/application/institution-card-rules";
import { replayOverviewStatements as replayDashboardStatements } from "~/modules/creditCards/application/credit-overview";
import { projectedYieldContext } from "~/modules/reference-rates/application/projected-yield-context";
import { businessDateSql } from "~/shared/infra/sql/business-date";

export { replayOverviewStatements as replayDashboardStatements } from "~/modules/creditCards/application/credit-overview";

import { monetaryBalancesSql } from "~/modules/accounts/application/monetary-balances-sql";
import { normalizeRecurrence } from "~/modules/recurring/application/recurrences";
import { withRawTransaction } from "~/shared/infra/sql";
import { dateKey } from "./dashboard-calculations";

type Query = <Row extends Record<string, unknown>>(text: string, values?: unknown[]) => Promise<Row[]>;

export interface DashboardDataRow extends Record<string, unknown> {
	data: Record<string, unknown>;
	kind: string;
}

export interface DashboardBalanceRow extends Record<string, unknown> {
	accountId: string;
	assetCode?: string;
	currency?: string;
	balance: number | string;
	date: string;
}

export interface DashboardAccount {
	currency?: string;
	id: string;
	isPrimary?: boolean;
	isDefaultForStatements?: boolean;
	isHidden?: boolean;
	institutionId: null | string;
	installmentRemainderOnFirst?: boolean;
	institutionName: null | string;
	name: null | string;
	type: string;
}

export interface DashboardCard {
	currency?: string;
	paymentAccountId?: null | string;
	creditLimit: number;
	dueDay: number;
	excludeFromTotals: boolean;
	financialAccountId: string;
	id: string;
	ignoreStatementsBefore: null | string;
	institutionId: null | string;
	statementClosingInclusive?: boolean;
	installmentRemainderOnFirst?: boolean;
	institutionName: null | string;
	name: null | string;
	refundPolicy: CreditBook["card"]["refundPolicy"];
	statementDay: number;
	workingDueDate: boolean;
}

export interface DashboardStatement {
	recurringAmount?: number;
	balanceAmount: number;
	chargesAmount: number;
	creditCardId: string;
	dueDate: Date;
	id: string;
	paidAmount: number;
	statementDate: Date;
	totalAmount: number;
}

export interface DashboardSchedule {
	amount: number;
	billingDay?: null | number;
	dayOfMonth?: null | number;
	dayOfWeek: null | number;
	endDate: Date | null;
	frequency: string;
	id: string;
	name?: string;
	financialAccountId?: null | string;
	paymentMethod?: string;
	payDay?: null | number;
	source?: string;
	startDate: Date;
}

export interface DashboardFlow {
	nativeAmount?: string;
	nativeCurrency?: string;
	destinationCurrency?: string;
	description?: string | null;
	yieldIncome?: boolean;
	tagIds?: readonly string[];
	destinationAmount?: number | null;
	currency?: string;
	cardPayment?: boolean;
	id?: string;
	recurringAmount?: number;
	originAccountId?: null | string;
	destinationAccountId?: null | string;
	recurring?: boolean;
	amount: number;
	date: Date;
	type: string;
}

export interface DashboardForecastTransaction extends DashboardFlow {
	description: null | string;
	id: string;
}

export interface DashboardLoanPayment {
	currency?: string;
	dueDate: Date;
	id: string;
	lender: string;
	loanId: string;
	paidDate: Date | null;
	totalPaid: number;
}

const comparisonOverviewSql = `
WITH visible_cards AS (
  SELECT card.*, account."userId", account."institutionId", institution."creditRefundPolicy" AS "refundPolicy", COALESCE(institution."creditInstallmentRemainderOnFirst", false) AS "installmentRemainderOnFirst", COALESCE(institution."creditStatementClosingInclusive", false) AS "statementClosingInclusive"
  FROM "CreditCard" card
  JOIN "FinancialAccount" account ON account."id" = card."financialAccountId"
  LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
  WHERE account."userId" = $1 AND NOT account."isHidden"
), purchase_plans AS (
  SELECT purchase."id" AS "purchaseId",
         jsonb_agg(plan."amount" ORDER BY plan."number") AS "installmentAmounts",
         jsonb_agg(plan."number" ORDER BY plan."number") FILTER (WHERE plan."hasImportedAmount") AS "importedNumbers",
         jsonb_agg(CASE WHEN plan."statementDate" IS NULL THEN NULL ELSE jsonb_build_object(
           'statementDate', plan."statementDate", 'dueDate', plan."dueDate"
         ) END ORDER BY plan."number") AS "statementDates"
  FROM "CreditPurchaseRecord" purchase
  JOIN visible_cards card ON card."id" = purchase."creditCardId"
  JOIN "CreditInstallmentPlan" plan ON plan."purchaseId" = purchase."id"
  GROUP BY purchase."id"
)
SELECT 'account' AS kind, jsonb_build_object(
  'currency', account."yieldCurrency", 'id', account."id", 'institutionId', account."institutionId", 'institutionName', COALESCE(account."institutionAlias", institution."name"),
  'name', account."name", 'type', CASE WHEN rewards."kind" = 'CASHBACK' THEN 'CASHBACK' ELSE account."type"::text END, 'isPrimary', account."isPrimary", 'isDefaultForStatements', account."isDefaultForStatements", 'isHidden', account."isHidden"
) AS data
FROM "FinancialAccount" account
LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
LEFT JOIN "RewardsAccount" rewards ON rewards."financialAccountId" = account."id"
WHERE account."userId" = $1 AND NOT account."isHidden"
UNION ALL
SELECT 'card', jsonb_build_object(
  'currency', card."currency", 'creditLimit', card."creditLimit", 'excludeFromTotals', card."excludeFromTotals", 'paymentAccountId', card."paymentAccountId",
  'dueDay', card."dueDay", 'statementDay', card."statementDay",
  'financialAccountId', card."financialAccountId", 'id', card."id",
  'ignoreStatementsBefore', card."ignoreStatementsBefore", 'institutionId', card."institutionId",
  'institutionName', COALESCE(account."institutionAlias", institution."name"), 'name', account."name", 'refundPolicy', card."refundPolicy",
  'statementClosingInclusive', card."statementClosingInclusive",
  'installmentRemainderOnFirst', card."installmentRemainderOnFirst",
  'workingDueDate', ${workingDueDateSql("account")}
)
FROM visible_cards card
JOIN "FinancialAccount" account ON account."id" = card."financialAccountId"
LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
UNION ALL
SELECT 'statement', jsonb_build_object(
  'creditCardId', statement."creditCardId", 'dueDate', statement."dueDate", 'id', statement."id",
  'paidAmount', statement."paidAmount", 'statementDate', statement."statementDate",
  'totalAmount', statement."totalAmount", 'isPaid', statement."isPaid", 'isFullySynced', statement."isFullySynced"
)
FROM "CreditCardStatement" statement
JOIN visible_cards card ON card."id" = statement."creditCardId"
UNION ALL
SELECT 'purchase', to_jsonb(purchase) || jsonb_build_object(
  'installmentAmounts', plans."installmentAmounts", 'importedNumbers', COALESCE(plans."importedNumbers", '[]'::jsonb),
  'statementDates', plans."statementDates"
)
FROM "CreditPurchaseRecord" purchase
JOIN visible_cards card ON card."id" = purchase."creditCardId"
JOIN purchase_plans plans ON plans."purchaseId" = purchase."id"
UNION ALL
SELECT 'installment', to_jsonb(installment) || jsonb_build_object('creditCardId', purchase."creditCardId")
FROM "CreditInstallmentRecord" installment
JOIN "CreditPurchaseRecord" purchase ON purchase."id" = installment."purchaseId"
JOIN visible_cards card ON card."id" = purchase."creditCardId"
UNION ALL
SELECT 'refund', to_jsonb(refund) || jsonb_build_object('creditCardId', purchase."creditCardId")
FROM "CreditRefundRecord" refund
JOIN "CreditPurchaseRecord" purchase ON purchase."id" = refund."purchaseId"
JOIN visible_cards card ON card."id" = purchase."creditCardId"
UNION ALL
SELECT 'charge', to_jsonb(charge) || jsonb_build_object('creditCardId', statement."creditCardId")
FROM "CreditStatementCharge" charge
JOIN "CreditCardStatement" statement ON statement."id" = charge."statementId"
JOIN visible_cards card ON card."id" = statement."creditCardId"
UNION ALL
SELECT 'payment', jsonb_build_object(
  'amount', payment."amount", 'paymentAmount', payment."paymentAmount", 'bookingCurrency', payment."bookingCurrency", 'creditCardId', payment."paymentCreditCardId", 'date', payment."date", 'id', payment."id"
)
FROM "Transaction" payment
JOIN visible_cards card ON card."id" = payment."paymentCreditCardId"
WHERE payment."userId" = $1
`;

const overviewSql = `${comparisonOverviewSql}
UNION ALL
SELECT 'debt', jsonb_build_object(
  'balance', COALESCE(sum(CASE WHEN event."createdByUserId" = $1 THEN event."effect" ELSE -event."effect" END), 0),
  'currency', COALESCE(event."currency", 'BRL'), 'id', person."id", 'name', person."name"
)
FROM "DebtPerson" person
LEFT JOIN "DebtEvent" event ON event."debtPersonId" = person."id" AND event."deletedAt" IS NULL
WHERE person."userId" = $1 AND person."hiddenAt" IS NULL
GROUP BY person."id", person."name", COALESCE(event."currency", 'BRL')`;

const schedulesSql = `
SELECT 'recurrence' AS kind, to_jsonb(schedule) || jsonb_build_object('tagIds', COALESCE((SELECT jsonb_agg(assignment."categoryId") FROM "TagAssignment" assignment WHERE assignment."entityId"=schedule."id" AND assignment."entityType"='RECURRENCE'), '[]'::jsonb)) AS data
FROM "Recurrence" schedule WHERE "userId" = $1 AND "isActive"
UNION ALL
SELECT 'budget', to_jsonb(budget) FROM "MonthlyBudget" budget WHERE budget."userId"=$1 AND budget."deletedAt" IS NULL
UNION ALL
SELECT 'occurrence', jsonb_build_object('recurrenceId', occurrence."recurrenceId", 'date', occurrence."date")
FROM "RecurrenceOccurrence" occurrence
JOIN "Recurrence" schedule ON schedule."id" = occurrence."recurrenceId"
WHERE schedule."userId" = $1 AND occurrence."date" >= $2::date
UNION ALL
SELECT 'loanPayment', jsonb_build_object(
  'dueDate', payment."dueDate", 'id', payment."id", 'paidDate', payment."paidDate",
  'currency', payment."currency", 'totalPaid', payment."totalPaid",
  'lender', loan."lender", 'loanId', loan."id"
)
FROM "LoanPayment" payment
JOIN "Loan" loan ON loan."id" = payment."loanId"
WHERE loan."userId" = $1 AND payment."paidDate" IS NULL AND payment."dueDate" >= $2::date`;

const comparisonMovementsSql = `
SELECT 'flow' AS kind, jsonb_build_object(
  'tagIds', COALESCE((SELECT jsonb_agg(assignment."categoryId") FROM "TagAssignment" assignment WHERE assignment."entityId"=transaction."id" AND assignment."entityType"='TRANSACTION'), '[]'::jsonb), 'currency', transaction."bookingCurrency", 'destinationCurrency', transaction."destinationCurrency", 'destinationAmount', transaction."destinationAmount"::text, 'cardPayment', (transaction."paymentCreditCardId" IS NOT NULL OR EXISTS(SELECT 1 FROM "DetachedFinancialRecord" detached WHERE detached."entityType"='Transaction' AND detached."entityId"=transaction."id" AND detached."kind"='CARD_PAYMENT')), 'id', transaction."id", 'description', transaction."description", 'amount', transaction."amount"::text, 'date', transaction."date", 'type', transaction."type"::text,
  'originAccountId', transaction."originFinancialAccountId", 'destinationAccountId', transaction."destinationFinancialAccountId", 'recurring', transaction."recurrenceId" IS NOT NULL
) AS data
FROM "Transaction" transaction
WHERE transaction."userId" = $1 AND transaction."date" BETWEEN $2::date AND $3::date
UNION ALL
SELECT 'flow', jsonb_build_object('currency', fee->>'assetCode', 'originAccountId', transaction."originFinancialAccountId", 'amount', fee->>'amount', 'date', transaction."date", 'type', 'EXPENSE', 'recurring', transaction."recurrenceId" IS NOT NULL)
FROM "Transaction" transaction CROSS JOIN LATERAL jsonb_array_elements(COALESCE(transaction."fees"::jsonb, '[]'::jsonb)) fee
WHERE transaction."userId"=$1 AND transaction."date" BETWEEN $2::date AND $3::date
AND transaction."originFinancialAccountId" IS NOT NULL AND fee->>'type'='FIXED'
AND fee->>'assetCode' IS NOT NULL AND fee->>'assetCode'<>transaction."currency"
UNION ALL
SELECT 'flow', jsonb_build_object('currency',COALESCE(payment."accountCurrency",payment."currency"),'originAccountId',payment."financialAccountId",'amount',COALESCE(payment."accountAmount",payment."totalPaid"),'date',payment."paidDate",'type','EXPENSE','recurring',false)
FROM "LoanPayment" payment JOIN "Loan" loan ON loan."id"=payment."loanId"
WHERE loan."userId"=$1 AND payment."transactionId" IS NULL AND payment."paidDate" BETWEEN $2::date AND $3::date
UNION ALL
SELECT 'flow', jsonb_build_object('yieldIncome', true, 'currency', entry."assetCode", 'destinationAccountId', entry."financialAccountId", 'amount', entry."amount", 'date', entry."date", 'type', 'INCOME', 'recurring', false)
FROM "FinancialAccountYield" entry
JOIN "FinancialAccount" account ON account."id" = entry."financialAccountId"
WHERE account."userId" = $1 AND entry."date" BETWEEN $2::date AND LEAST($3::date, ${businessDateSql})
  AND NOT entry."isExcluded" AND entry."amount" IS NOT NULL
UNION ALL
SELECT 'flow', jsonb_build_object('currency', account."yieldCurrency", 'destinationAccountId', account."id", 'amount', purchase."cashbackAmount", 'date', purchase."purchaseDate", 'type', 'INCOME', 'recurring', false)
FROM "CreditPurchaseRecord" purchase
JOIN "FinancialAccount" account ON account."id" = purchase."cashbackAccountId"
WHERE purchase."userId" = $1 AND purchase."purchaseDate" BETWEEN $2::date AND LEAST($3::date, ${businessDateSql})
  AND (account."type" IN ('CHECKING', 'CASH', 'SAVINGS', 'INVESTMENT') OR EXISTS (SELECT 1 FROM "RewardsAccount" r WHERE r."financialAccountId"=account."id" AND r."kind"='CASHBACK')) AND purchase."cashbackAmount" > 0
UNION ALL
SELECT 'flow', jsonb_build_object('currency',account."yieldCurrency",'destinationAccountId',account."id",'amount',reversal.amount,'date',reversal."date",'type','INCOME','recurring',false)
FROM (${cashbackReversalsSql}) reversal JOIN "FinancialAccount" account ON account."id"=reversal."cashbackAccountId"
WHERE account."userId"=$1 AND reversal."date" BETWEEN $2::date AND LEAST($3::date,${businessDateSql})
 AND (account."type" IN ('CHECKING','CASH','SAVINGS','INVESTMENT') OR EXISTS(SELECT 1 FROM "RewardsAccount" reward WHERE reward."financialAccountId"=account."id" AND reward."kind"='CASHBACK'))
UNION ALL
SELECT 'flow', jsonb_build_object('currency',account."yieldCurrency",'destinationAccountId',account."id",'amount',credit."amount",'date',credit."date",'type','INCOME','recurring',false)
FROM "DetachedRewardCredit" credit JOIN "FinancialAccount" account ON account."id"=credit."financialAccountId"
WHERE account."userId"=$1 AND credit."date" BETWEEN $2::date AND LEAST($3::date,${businessDateSql})
 AND EXISTS(SELECT 1 FROM "RewardsAccount" reward WHERE reward."financialAccountId"=account."id" AND reward."kind"='CASHBACK')
UNION ALL
SELECT 'linked', jsonb_build_object(
  'date', transaction."date", 'sourceId', transaction."recurrenceId"
)
FROM "Transaction" transaction
WHERE transaction."userId" = $1 AND transaction."date" BETWEEN $4::date AND $3::date
  AND transaction."recurrenceId" IS NOT NULL
`;

const movementsSql = `${comparisonMovementsSql}
UNION ALL
SELECT 'forecastTransaction', jsonb_build_object(
  'currency', transaction."bookingCurrency", 'amount', transaction."amount"::text, 'date', transaction."date", 'description', COALESCE(
    NULLIF(NULLIF(BTRIM(transaction."description"), ''), 'Compra'), NULLIF(BTRIM(transaction."storeName"), ''), NULLIF(BTRIM(transaction."description"), ''),
    CASE WHEN transaction."paymentCreditCardId" IS NOT NULL THEN 'Pagamento do cartão - ' || COALESCE(payment_account."name", payment_account."institutionAlias", payment_institution."name", 'Cartão de crédito') END
  ),
  'id', transaction."id", 'type', transaction."type"::text
)
FROM "Transaction" transaction
LEFT JOIN "CreditCard" payment_card ON payment_card."id" = transaction."paymentCreditCardId"
LEFT JOIN "FinancialAccount" payment_account ON payment_account."id" = payment_card."financialAccountId"
LEFT JOIN "FinancialInstitution" payment_institution ON payment_institution."id" = payment_account."institutionId"
WHERE transaction."userId" = $1 AND transaction."date" > $4::date AND transaction."date" <= $3::date
  AND transaction."type" <> 'TRANSFER'
  AND transaction."recurrenceId" IS NULL
UNION ALL
SELECT 'activityDate', jsonb_build_object('date', transaction."date")
FROM "Transaction" transaction
WHERE transaction."userId" = $1 AND transaction."date" BETWEEN $5::date AND $6::date
GROUP BY transaction."date"
UNION ALL
SELECT 'activityDate', jsonb_build_object('date', purchase."purchaseDate")
FROM "CreditPurchaseRecord" purchase
WHERE purchase."userId" = $1
  AND purchase."purchaseDate" BETWEEN $5::date AND $6::date
GROUP BY purchase."purchaseDate"`;

const rowsByKind = (rows: DashboardDataRow[], kind: string) =>
	rows.filter(row => row.kind === kind).map(row => row.data);
const asDate = (value: unknown) => new Date(`${String(value).slice(0, 10)}T12:00:00`);
const asDateKey = (value: unknown) => String(value).slice(0, 10);
const asTimestamp = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value));
const asSchedule = (row: Record<string, unknown>) =>
	({
		...row,
		endDate: row.endDate ? asDate(row.endDate) : null,
		startDate: asDate(row.startDate),
	}) as unknown as DashboardSchedule;

export interface DashboardDataRange {
	balanceDates: Date[];
	comparisonEnd: Date;
	comparisonStart: Date;
	periodEnd: Date;
	periodStart: Date;
	projectionStart: Date;
	today: Date;
}

export async function loadDashboardData(userId: string, range: DashboardDataRange, comparisonOnly = false) {
	const loaded = await withRawTransaction(query => loadDashboardRows(query, userId, range, comparisonOnly));
	loaded.projectedYields = await projectedYieldContext(
		userId,
		loaded.accounts.map(account => account.id),
		range.projectionStart,
		max([range.periodEnd, range.comparisonEnd]),
	);
	return loaded;
}

export async function loadDashboardRows(
	query: Query,
	userId: string,
	range: DashboardDataRange,
	comparisonOnly = false,
) {
	const overviewRows = await query<DashboardDataRow>(comparisonOnly ? comparisonOverviewSql : overviewSql, [
		userId,
	]);
	const scheduleRows = await query<DashboardDataRow>(schedulesSql, [userId, dateKey(range.today)]);
	const movementRows = await query<DashboardDataRow>(
		comparisonOnly ? comparisonMovementsSql : movementsSql,
		[
			userId,
			`${dateKey(min([range.comparisonStart, range.projectionStart])).slice(0, 7)}-01`,
			dateKey(range.comparisonEnd),
			dateKey(range.projectionStart),
			...(comparisonOnly ? [] : [dateKey(range.periodStart), dateKey(range.periodEnd)]),
		],
	);
	const monthlyBudgets = rowsByKind(scheduleRows, "budget").map(row => ({
		...row,
		amount: Number(row.amount),
	})) as unknown as MonthlyBudget[];
	const activityDates = rowsByKind(movementRows, "activityDate").map(row => asDate(row.date));
	const balanceDates = [...range.balanceDates, ...activityDates];
	const balanceRows = await query<DashboardBalanceRow>(monetaryBalancesSql, [
		userId,
		[...new Set(balanceDates.map(dateKey))],
	]);
	const cards = rowsByKind(overviewRows, "card") as unknown as DashboardCard[];
	const recurrences = rowsByKind(scheduleRows, "recurrence").map(row => ({
		...normalizeRecurrence(row),
		...({ tagIds: (row.tagIds ?? []) as string[] } as { tagIds?: string[] }),
	}));
	const currentStatements = replayDashboardStatements(userId, cards, overviewRows, dateKey(range.today));
	const recurringPayments = new Map(
		rowsByKind(overviewRows, "payment").map(row => [String(row.id), Number(row.recurringAmount ?? 0)]),
	);
	const projectedCardPaymentAmounts = new Map<string, number>();
	let projectedStatements: ReturnType<typeof replayDashboardStatements> | undefined;
	const nativeRecurrences = recurrences.filter(
		row =>
			(row.currency ?? "BRL") === (cards.find(card => card.id === row.creditCardId)?.currency ?? "BRL"),
	);
	const allNativeRecurrences = nativeRecurrences.length === recurrences.length;
	const nativeStatements = () =>
		(projectedStatements ??= replayDashboardStatements(
			userId,
			cards,
			overviewRows,
			dateKey(range.today),
			nativeRecurrences,
			dateKey(range.comparisonEnd),
			rowsByKind(scheduleRows, "occurrence") as unknown as Array<{
				recurrenceId: string;
				date: string;
			}>,
			projectedCardPaymentAmounts,
		));
	return {
		...({ projectedCardPaymentAmounts } as { projectedCardPaymentAmounts?: Map<string, number> }),
		...({ monthlyBudgets } as { monthlyBudgets?: MonthlyBudget[] }),
		accounts: rowsByKind(overviewRows, "account") as unknown as DashboardAccount[],
		activityDates,
		balanceRows,
		cards,
		debts: rowsByKind(overviewRows, "debt") as unknown as Array<{
			currency?: string;
			balance: number;
			id: string;
			name: string;
		}>,
		flows: rowsByKind(movementRows, "flow").map(row => ({
			...row,
			...(row.cardPayment ? { recurringAmount: recurringPayments.get(String(row.id)) ?? 0 } : {}),
			date: asDate(row.date),
		})) as unknown as DashboardFlow[],
		forecastTransactions: rowsByKind(movementRows, "forecastTransaction").map(row => ({
			...row,
			date: asDate(row.date),
		})) as unknown as DashboardForecastTransaction[],
		linkedTransactions: [
			...rowsByKind(movementRows, "linked"),
			...rowsByKind(scheduleRows, "occurrence").map(row => ({
				date: row.date,
				sourceId: row.recurrenceId,
			})),
		],
		loanPayments: rowsByKind(scheduleRows, "loanPayment").map(row => ({
			...row,
			dueDate: asDate(row.dueDate),
			paidDate: row.paidDate ? asDate(row.paidDate) : null,
		})) as unknown as DashboardLoanPayment[],
		...({
			projectStatements: (convert: RecurrenceMoneyConverter) =>
				// Conversion is the identity when no recurrence differs from its card's currency.
				allNativeRecurrences
					? nativeStatements()
					: replayDashboardStatements(
							userId,
							cards,
							overviewRows,
							dateKey(range.today),
							recurrences,
							dateKey(range.comparisonEnd),
							rowsByKind(scheduleRows, "occurrence") as unknown as Array<{
								recurrenceId: string;
								date: string;
							}>,
							projectedCardPaymentAmounts,
							convert,
						),
		} as {
			projectStatements?: (
				convert: RecurrenceMoneyConverter,
			) => ReturnType<typeof replayDashboardStatements>;
		}),
		// Lazy: forecasts replay every card through the horizon, and currency-aware callers replace this value.
		get projectedStatements() {
			return nativeStatements();
		},
		set projectedStatements(value: ReturnType<typeof replayDashboardStatements>) {
			projectedStatements = value;
		},
		projectedYields: null as Awaited<ReturnType<typeof projectedYieldContext>> | null,
		recurrences,
		recurring: [],
		salaries: [],
		statements: comparisonOnly ? [] : currentStatements,
		subscriptions: [],
	};
}
