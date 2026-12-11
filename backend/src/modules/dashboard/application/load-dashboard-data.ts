import type { CreditBook } from "@zaimu/finance/credit-book";
import type { MonthlyBudget } from "@zaimu/finance/monthly-budget";
import type { RecurrenceMoneyConverter } from "@zaimu/finance/recurrence-projection";
import { max, min } from "date-fns";
import { cashbackReversalsSql } from "~/modules/accounts/application/cashback-reversals-sql";
import { workingDueDateSql } from "~/modules/accounts/application/institution-card-rules";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import {
	creditOverviewChargeJson,
	creditOverviewPurchaseJson,
	creditOverviewRefundJson,
	replayOverviewStatements as replayDashboardStatements,
} from "~/modules/creditCards/application/credit-overview";
import { projectedYieldContext } from "~/modules/reference-rates/application/projected-yield-context";
import {
	accessSql,
	accountScopeSql,
	budgetScopeSql,
	loanScopeSql,
	movementScopeSql,
	recurrenceScopeSql,
	type ScopeParams,
} from "~/modules/sharing/application/shared-scope";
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
	networkId?: string | null;
	currency?: string;
	balance: number | string;
	date: string;
}

export type DashboardAccess = "EDIT" | "OWNER" | "VIEW";

export interface DashboardAccount {
	access?: DashboardAccess;
	ownerId?: string;
	currency?: string;
	id: string;
	isPrimary?: boolean;
	isDefaultForStatements?: boolean;
	isHidden?: boolean;
	institutionId: null | string;
	installmentRemainderOnFirst?: boolean;
	institutionName: null | string;
	institutionLogoUrl?: null | string;
	name: null | string;
	type: string;
}

export interface DashboardCard {
	access?: DashboardAccess;
	ownerId?: string;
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
	institutionLogoUrl?: null | string;
	name: null | string;
	sameStatementRefundPolicy?: CreditBook["card"]["sameStatementRefundPolicy"];
	laterStatementRefundPolicy?: CreditBook["card"]["laterStatementRefundPolicy"];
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
	access?: DashboardAccess;
	ownerId?: string;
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
	tags?: readonly string[];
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
	access?: DashboardAccess;
	ownerId?: string;
	description: null | string;
	id: string;
}

export interface DashboardLoanPayment {
	access?: DashboardAccess;
	ownerId?: string;
	currency?: string;
	dueDate: Date;
	id: string;
	lender: string;
	loanId: string;
	paidDate: Date | null;
	tags?: readonly string[];
	totalPaid: number;
}

const comparisonOverviewSql = (view: ViewContext, s: ScopeParams) => `
WITH visible_cards AS (
  SELECT card.*, account."userId", account."institutionId", institution."creditRefundSameStatementPolicy" AS "sameStatementRefundPolicy", institution."creditRefundLaterStatementPolicy" AS "laterStatementRefundPolicy", COALESCE(institution."creditInstallmentRemainderOnFirst", false) AS "installmentRemainderOnFirst", COALESCE(institution."creditStatementClosingInclusive", false) AS "statementClosingInclusive"
  FROM "CreditCard" card
  JOIN "FinancialAccount" account ON account."id" = card."financialAccountId"
  LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
  WHERE ${accountScopeSql(view, "account", s)} AND NOT account."isHidden"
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
  WHERE ${movementScopeSql(view, "purchase", s, "CREDIT_PURCHASE")}
  GROUP BY purchase."id"
)
SELECT 'account' AS kind, jsonb_build_object(
  'currency', account."yieldCurrency", 'id', account."id", 'institutionId', account."institutionId", 'institutionName', COALESCE(account."institutionAlias", institution."name"), 'institutionLogoUrl', institution."logoUrl",
  'name', account."name", 'ownerId', account."userId", 'access', ${accessSql("account", "FinancialAccount", s)}, 'type', CASE WHEN rewards."kind" = 'CASHBACK' THEN 'CASHBACK' ELSE account."type"::text END, 'isPrimary', account."isPrimary", 'isDefaultForStatements', account."isDefaultForStatements", 'isHidden', account."isHidden"
) AS data
FROM "FinancialAccount" account
LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
LEFT JOIN "RewardsAccount" rewards ON rewards."financialAccountId" = account."id"
WHERE ${accountScopeSql(view, "account", s)} AND NOT account."isHidden"
UNION ALL
SELECT 'card', jsonb_build_object(
  'ownerId', account."userId", 'access', ${accessSql("account", "FinancialAccount", s)},
  'currency', card."currency", 'creditLimit', card."creditLimit", 'excludeFromTotals', card."excludeFromTotals", 'paymentAccountId', card."paymentAccountId",
  'dueDay', card."dueDay", 'statementDay', card."statementDay",
  'financialAccountId', card."financialAccountId", 'id', card."id",
  'ignoreStatementsBefore', card."ignoreStatementsBefore", 'institutionId', card."institutionId",
  'institutionName', COALESCE(account."institutionAlias", institution."name"), 'institutionLogoUrl', institution."logoUrl", 'name', account."name", 'sameStatementRefundPolicy', card."sameStatementRefundPolicy", 'laterStatementRefundPolicy', card."laterStatementRefundPolicy",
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
SELECT 'purchase', ${creditOverviewPurchaseJson} || jsonb_build_object(
  'installmentAmounts', plans."installmentAmounts", 'importedNumbers', COALESCE(plans."importedNumbers", '[]'::jsonb),
  'statementDates', plans."statementDates"
)
FROM "CreditPurchaseRecord" purchase
JOIN visible_cards card ON card."id" = purchase."creditCardId"
JOIN purchase_plans plans ON plans."purchaseId" = purchase."id"
WHERE ${movementScopeSql(view, "purchase", s, "CREDIT_PURCHASE")}
UNION ALL
SELECT 'installment', jsonb_build_object(
  'amount', installment."amount", 'creditCardId', purchase."creditCardId", 'hasImportedAmount', installment."hasImportedAmount",
  'id', installment."id", 'isSettled', installment."isSettled", 'number', installment."number",
  'occurrenceDate', installment."occurrenceDate", 'purchaseId', installment."purchaseId",
  'settledByPurchaseId', installment."settledByPurchaseId", 'statementId', installment."statementId"
)
FROM "CreditInstallmentRecord" installment
JOIN "CreditPurchaseRecord" purchase ON purchase."id" = installment."purchaseId"
JOIN visible_cards card ON card."id" = purchase."creditCardId"
WHERE ${movementScopeSql(view, "purchase", s, "CREDIT_PURCHASE")}
UNION ALL
SELECT 'refund', ${creditOverviewRefundJson}
FROM "CreditRefundRecord" refund
JOIN "CreditPurchaseRecord" purchase ON purchase."id" = refund."purchaseId"
JOIN visible_cards card ON card."id" = purchase."creditCardId"
WHERE ${movementScopeSql(view, "purchase", s, "CREDIT_PURCHASE")}
UNION ALL
SELECT 'charge', ${creditOverviewChargeJson}
FROM "CreditStatementCharge" charge
JOIN "CreditCardStatement" statement ON statement."id" = charge."statementId"
JOIN visible_cards card ON card."id" = statement."creditCardId"
UNION ALL
SELECT 'payment', jsonb_build_object(
  'amount', payment."amount", 'paymentAmount', payment."paymentAmount", 'bookingCurrency', payment."bookingCurrency", 'creditCardId', payment."paymentCreditCardId", 'date', payment."date", 'id', payment."id"
)
FROM "Transaction" payment
JOIN visible_cards card ON card."id" = payment."paymentCreditCardId"
WHERE ${movementScopeSql(view, "payment", s)}
`;

const overviewSql = (view: ViewContext, s: ScopeParams) => `${comparisonOverviewSql(view, s)}
UNION ALL
SELECT 'debt', jsonb_build_object(
  'balance', COALESCE(sum(CASE WHEN event."createdByUserId" = $1 THEN event."effect" ELSE -event."effect" END), 0),
  'currency', COALESCE(event."currency", 'BRL'), 'id', person."id", 'name', person."name"
)
FROM "DebtPerson" person
LEFT JOIN "DebtEvent" event ON event."debtPersonId" = person."id" AND event."deletedAt" IS NULL
WHERE person."userId" = $1 AND person."hiddenAt" IS NULL
GROUP BY person."id", person."name", COALESCE(event."currency", 'BRL')`;

const schedulesSql = (view: ViewContext, s: ScopeParams) => `
SELECT 'recurrence' AS kind, to_jsonb(schedule) || jsonb_build_object('tags', COALESCE((SELECT jsonb_agg(assignment."tag" ORDER BY assignment."tag") FROM "TagAssignment" assignment WHERE assignment."entityId"=schedule."id" AND assignment."entityType"='RECURRENCE'), '[]'::jsonb), 'ownerId', schedule."userId", 'access', ${accessSql("schedule", "Recurrence", s)}) AS data
FROM "Recurrence" schedule WHERE ${recurrenceScopeSql(view, "schedule", s)} AND "isActive"
UNION ALL
SELECT 'budget', to_jsonb(budget) || jsonb_build_object('ownerId', budget."userId", 'access', ${accessSql("budget", "MonthlyBudget", s)}) FROM "MonthlyBudget" budget WHERE ${budgetScopeSql(view, "budget", s)} AND budget."deletedAt" IS NULL
UNION ALL
SELECT 'occurrence', jsonb_build_object('recurrenceId', occurrence."recurrenceId", 'date', occurrence."date")
FROM "RecurrenceOccurrence" occurrence
JOIN "Recurrence" schedule ON schedule."id" = occurrence."recurrenceId"
WHERE ${recurrenceScopeSql(view, "schedule", s)} AND occurrence."date" >= $2::date
UNION ALL
SELECT 'loanPayment', jsonb_build_object(
  'dueDate', payment."dueDate", 'id', payment."id", 'paidDate', payment."paidDate",
  'currency', payment."currency", 'totalPaid', payment."totalPaid",
  'lender', loan."lender", 'loanId', loan."id",
  'tags', COALESCE((SELECT jsonb_agg(assignment."tag" ORDER BY assignment."tag") FROM "TagAssignment" assignment WHERE assignment."entityType"='LOAN' AND assignment."entityId"=loan."id"), '[]'::jsonb),
  'ownerId', loan."userId", 'access', ${accessSql("loan", "Loan", s)}
)
FROM "LoanPayment" payment
JOIN "Loan" loan ON loan."id" = payment."loanId"
WHERE ${loanScopeSql(view, "loan", s)} AND payment."paidDate" IS NULL AND payment."dueDate" >= $2::date`;

const comparisonMovementsSql = (view: ViewContext, s: ScopeParams) => `
SELECT 'flow' AS kind, jsonb_build_object(
  'tags', COALESCE((SELECT jsonb_agg(assignment."tag" ORDER BY assignment."tag") FROM "TagAssignment" assignment WHERE assignment."entityId"=transaction."id" AND assignment."entityType"='TRANSACTION'), '[]'::jsonb), 'currency', transaction."bookingCurrency", 'destinationCurrency', transaction."destinationCurrency", 'destinationAmount', transaction."destinationAmount"::text, 'cardPayment', (transaction."paymentCreditCardId" IS NOT NULL OR EXISTS(SELECT 1 FROM "DetachedFinancialRecord" detached WHERE detached."entityType"='Transaction' AND detached."entityId"=transaction."id" AND detached."kind"='CARD_PAYMENT')), 'id', transaction."id", 'description', transaction."description", 'amount', transaction."amount"::text, 'date', transaction."date", 'type', transaction."type"::text,
  'originAccountId', transaction."originFinancialAccountId", 'destinationAccountId', transaction."destinationFinancialAccountId", 'recurring', transaction."recurrenceId" IS NOT NULL
) AS data
FROM "Transaction" transaction
WHERE ${movementScopeSql(view, "transaction", s)} AND transaction."date" BETWEEN $2::date AND $3::date
UNION ALL
SELECT 'flow', jsonb_build_object('currency', fee->>'assetCode', 'originAccountId', transaction."originFinancialAccountId", 'amount', fee->>'amount', 'date', transaction."date", 'type', 'EXPENSE', 'recurring', transaction."recurrenceId" IS NOT NULL)
FROM "Transaction" transaction CROSS JOIN LATERAL jsonb_array_elements(COALESCE(transaction."fees"::jsonb, '[]'::jsonb)) fee
WHERE ${movementScopeSql(view, "transaction", s)} AND transaction."date" BETWEEN $2::date AND $3::date
AND transaction."originFinancialAccountId" IS NOT NULL AND fee->>'type'='FIXED'
AND fee->>'assetCode' IS NOT NULL AND fee->>'assetCode'<>transaction."currency"
UNION ALL
SELECT 'flow', jsonb_build_object('currency',COALESCE(payment."accountCurrency",payment."currency"),'originAccountId',payment."financialAccountId",'amount',COALESCE(payment."accountAmount",payment."totalPaid"),'date',payment."paidDate",'type','EXPENSE','recurring',false)
FROM "LoanPayment" payment JOIN "Loan" loan ON loan."id"=payment."loanId"
WHERE ${loanScopeSql(view, "loan", s)} AND payment."transactionId" IS NULL AND payment."paidDate" BETWEEN $2::date AND $3::date
UNION ALL
SELECT 'flow', jsonb_build_object('yieldIncome', true, 'currency', entry."assetCode", 'destinationAccountId', entry."financialAccountId", 'amount', entry."amount", 'date', entry."date", 'type', 'INCOME', 'recurring', false)
FROM "FinancialAccountYield" entry
JOIN "FinancialAccount" account ON account."id" = entry."financialAccountId"
WHERE ${accountScopeSql(view, "account", s)} AND entry."date" BETWEEN $2::date AND LEAST($3::date, ${businessDateSql})
  AND NOT entry."isExcluded" AND entry."amount" IS NOT NULL
UNION ALL
SELECT 'flow', jsonb_build_object('currency', account."yieldCurrency", 'destinationAccountId', account."id", 'amount', purchase."cashbackAmount", 'date', purchase."purchaseDate", 'type', 'INCOME', 'recurring', false)
FROM "CreditPurchaseRecord" purchase
JOIN "FinancialAccount" account ON account."id" = purchase."cashbackAccountId"
WHERE ${movementScopeSql(view, "purchase", s, "CREDIT_PURCHASE")} AND ${accountScopeSql(view, "account", s)} AND purchase."purchaseDate" BETWEEN $2::date AND LEAST($3::date, ${businessDateSql})
  AND (account."type" IN ('CHECKING', 'CASH', 'SAVINGS', 'INVESTMENT') OR EXISTS (SELECT 1 FROM "RewardsAccount" r WHERE r."financialAccountId"=account."id" AND r."kind"='CASHBACK')) AND purchase."cashbackAmount" > 0
UNION ALL
SELECT 'flow', jsonb_build_object('currency',account."yieldCurrency",'destinationAccountId',account."id",'amount',reversal.amount,'date',reversal."date",'type','INCOME','recurring',false)
FROM (${cashbackReversalsSql}) reversal JOIN "FinancialAccount" account ON account."id"=reversal."cashbackAccountId"
WHERE ${accountScopeSql(view, "account", s)} AND reversal."date" BETWEEN $2::date AND LEAST($3::date,${businessDateSql})
 AND (account."type" IN ('CHECKING','CASH','SAVINGS','INVESTMENT') OR EXISTS(SELECT 1 FROM "RewardsAccount" reward WHERE reward."financialAccountId"=account."id" AND reward."kind"='CASHBACK'))
UNION ALL
SELECT 'flow', jsonb_build_object('currency',account."yieldCurrency",'destinationAccountId',account."id",'amount',credit."amount",'date',credit."date",'type','INCOME','recurring',false)
FROM "DetachedRewardCredit" credit JOIN "FinancialAccount" account ON account."id"=credit."financialAccountId"
WHERE ${accountScopeSql(view, "account", s)} AND credit."date" BETWEEN $2::date AND LEAST($3::date,${businessDateSql})
 AND EXISTS(SELECT 1 FROM "RewardsAccount" reward WHERE reward."financialAccountId"=account."id" AND reward."kind"='CASHBACK')
UNION ALL
SELECT 'linked', jsonb_build_object(
  'date', transaction."date", 'sourceId', transaction."recurrenceId"
)
FROM "Transaction" transaction
WHERE ${movementScopeSql(view, "transaction", s)} AND transaction."date" BETWEEN $4::date AND $3::date
  AND transaction."recurrenceId" IS NOT NULL
`;

const movementsSql = (view: ViewContext, s: ScopeParams) => `${comparisonMovementsSql(view, s)}
UNION ALL
SELECT 'forecastTransaction', jsonb_build_object(
  'currency', transaction."bookingCurrency", 'amount', transaction."amount"::text, 'date', transaction."date", 'description', COALESCE(
    NULLIF(NULLIF(BTRIM(transaction."description"), ''), 'Compra'), NULLIF(BTRIM(transaction."storeName"), ''), NULLIF(BTRIM(transaction."description"), ''),
    CASE WHEN transaction."paymentCreditCardId" IS NOT NULL THEN 'Pagamento do cartão - ' || COALESCE(payment_account."name", payment_account."institutionAlias", payment_institution."name", 'Cartão de crédito') END
  ),
  'id', transaction."id", 'type', transaction."type"::text,
  'ownerId', transaction."userId", 'access', ${accessSql("transaction", "Transaction", s)}
)
FROM "Transaction" transaction
LEFT JOIN "CreditCard" payment_card ON payment_card."id" = transaction."paymentCreditCardId"
LEFT JOIN "FinancialAccount" payment_account ON payment_account."id" = payment_card."financialAccountId"
LEFT JOIN "FinancialInstitution" payment_institution ON payment_institution."id" = payment_account."institutionId"
WHERE ${movementScopeSql(view, "transaction", s)} AND transaction."date" > $4::date AND transaction."date" <= $3::date
  AND transaction."type" <> 'TRANSFER'
  AND transaction."recurrenceId" IS NULL`;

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

type ProjectedYields = Awaited<ReturnType<typeof projectedYieldContext>>;

/** Projected yields are computed per owner because each owner's accounts load their own settings. */
async function viewProjectedYields(
	view: ViewContext,
	accounts: DashboardAccount[],
	range: DashboardDataRange,
): Promise<ProjectedYields> {
	const through = max([range.periodEnd, range.comparisonEnd]);
	const byOwner = Map.groupBy(accounts, account => account.ownerId ?? view.actorId);
	if (byOwner.size <= 1) {
		return projectedYieldContext(
			view.actorId,
			accounts.map(account => account.id),
			range.projectionStart,
			through,
		);
	}
	const contexts = await Promise.all(
		[...byOwner].map(async ([ownerId, rows]) => ({
			context: await projectedYieldContext(
				ownerId,
				rows.map(account => account.id),
				range.projectionStart,
				through,
			),
			ids: new Set(rows.map(account => account.id)),
		})),
	);
	const contextFor = (account: { id: string }) =>
		(contexts.find(entry => entry.ids.has(account.id)) ?? contexts[0]!).context;
	return {
		available: contexts.every(entry => entry.context.available),
		lots: new Map(contexts.flatMap(entry => [...entry.context.lots])),
		netYield: (account, balance, day, ledger) =>
			contextFor(account).netYield(account, balance, day, ledger),
		settleYield: (account, amount, day, ledger) =>
			contextFor(account).settleYield(account, amount, day, ledger),
		unavailableAccountIds: contexts.flatMap(entry => entry.context.unavailableAccountIds),
	};
}

export async function loadDashboardData(
	userId: string,
	range: DashboardDataRange,
	comparisonOnly = false,
	view: ViewContext = ownView(userId),
) {
	const loaded = await withRawTransaction(query =>
		loadDashboardRows(query, userId, range, comparisonOnly, view),
	);
	loaded.projectedYields = await viewProjectedYields(view, loaded.accounts, range);
	return loaded;
}

export async function loadDashboardRows(
	query: Query,
	userId: string,
	range: DashboardDataRange,
	comparisonOnly = false,
	view: ViewContext = ownView(userId),
) {
	// The actor is always $1 and the owner list is always the last parameter of each statement.
	const movementValues = [
		userId,
		`${dateKey(min([range.comparisonStart, range.projectionStart])).slice(0, 7)}-01`,
		dateKey(range.comparisonEnd),
		dateKey(range.projectionStart),
	];
	const overviewScope = { actor: "$1", owners: "$2" };
	const scheduleScope = { actor: "$1", owners: "$3" };
	const movementScope = { actor: "$1", owners: `$${movementValues.length + 1}` };
	const overviewRows = await query<DashboardDataRow>(
		comparisonOnly ? comparisonOverviewSql(view, overviewScope) : overviewSql(view, overviewScope),
		[userId, view.ownerIds],
	);
	const scheduleRows = await query<DashboardDataRow>(schedulesSql(view, scheduleScope), [
		userId,
		dateKey(range.today),
		view.ownerIds,
	]);
	const movementRows = await query<DashboardDataRow>(
		comparisonOnly ? comparisonMovementsSql(view, movementScope) : movementsSql(view, movementScope),
		[...movementValues, view.ownerIds],
	);
	const monthlyBudgets = rowsByKind(scheduleRows, "budget").map(row => ({
		...row,
		amount: Number(row.amount),
	})) as unknown as MonthlyBudget[];
	const accounts = rowsByKind(overviewRows, "account") as unknown as DashboardAccount[];
	const cards = rowsByKind(overviewRows, "card") as unknown as DashboardCard[];
	const requestedDates = [...new Set(range.balanceDates.map(dateKey))];
	const balanceRows = await query<DashboardBalanceRow>(monetaryBalancesSql, [userId, requestedDates]);
	// The ledger query is keyed by account owner, so shared owners are read one at a time and limited
	// to the accounts the view can see.
	const visibleAccountIds = new Set([
		...accounts.map(account => account.id),
		...cards.map(card => card.financialAccountId),
	]);
	for (const ownerId of view.ownerIds.filter(owner => owner !== userId))
		for (const row of await query<DashboardBalanceRow>(monetaryBalancesSql, [ownerId, requestedDates]))
			if (visibleAccountIds.has(row.accountId)) balanceRows.push(row);
	const recurrences = rowsByKind(scheduleRows, "recurrence").map(row => ({
		...normalizeRecurrence(row),
		...({
			access: row.access as DashboardAccess | undefined,
			ownerId: row.ownerId as string | undefined,
			tags: (row.tags ?? []) as string[],
		} as { access?: DashboardAccess; ownerId?: string; tags?: string[] }),
	}));
	const currentStatements = replayDashboardStatements(userId, cards, overviewRows, dateKey(range.today));
	const recurringPayments = new Map(
		rowsByKind(overviewRows, "payment").map(row => [String(row.id), Number(row.recurringAmount ?? 0)]),
	);
	const projectedCardPaymentAmounts = new Map<string, number>();
	let projectedStatements: ReturnType<typeof replayDashboardStatements> | undefined;
	const cardCurrencies = new Map<string, string>();
	for (const card of cards)
		if (!cardCurrencies.has(card.id)) cardCurrencies.set(card.id, card.currency ?? "BRL");
	const nativeRecurrences = recurrences.filter(
		row => (row.currency ?? "BRL") === (cardCurrencies.get(row.creditCardId as string) ?? "BRL"),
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
		accounts,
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
