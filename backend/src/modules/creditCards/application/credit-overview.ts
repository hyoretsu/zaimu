import { forecastCardPayments, recurringCardPaymentAmounts } from "@zaimu/finance/card-forecast";
import { type BookPurchase, type CreditBook, moneyCents, replayCreditBook } from "@zaimu/finance/credit-book";
import type { RecurrenceDefinition } from "@zaimu/finance/recurrence";
import {
	projectRecurrenceCreditBook,
	type RecurrenceMoneyConverter,
} from "@zaimu/finance/recurrence-projection";
import { cardPaymentAmount } from "@zaimu/finance/transaction-money";
import { workingDueDateSql } from "~/modules/accounts/application/institution-card-rules";
import type { ViewContext } from "~/modules/auth/view-context";
import { accountScopeSql } from "~/modules/sharing/application/shared-scope";
export interface CreditOverviewRow extends Record<string, unknown> {
	data: Record<string, unknown>;
	kind: string;
}

export interface CreditOverviewCard {
	currency?: string;
	creditLimit: number;
	calendarHistory?: import("@zaimu/finance/credit-card").CardCalendarPeriod[] | null;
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
	sameStatementRefundPolicy?: CreditBook["card"]["sameStatementRefundPolicy"];
	laterStatementRefundPolicy?: CreditBook["card"]["laterStatementRefundPolicy"];
	statementDay: number;
	workingDueDate: boolean;
}

export interface CreditOverviewStatement {
	calculatedTotalAmount: number;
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

/**
 * Only the purchase columns the finance replay reads. Audited by removal in
 * credit-overview-purchase-fields.integration.test.ts: fees, userId, currency, originalAmount,
 * exchangeRate, storeName, time and updatedAt are never read and stay out of the payload.
 */
const purchaseColumns = [
	"bookingCurrency",
	"cashbackAccountId",
	"cashbackAmount",
	"cashbackCurrency",
	"cashbackYieldPeriod",
	"cashbackYieldReferencePercentage",
	"cashbackYieldReferenceRate",
	"createdAt",
	"creditCardId",
	"description",
	"externalId",
	"feeAmount",
	"feeDescription",
	"id",
	"purchaseDate",
	"recurrenceId",
	"recurrenceOccurrenceDate",
	"refinancingFeeAmount",
	"totalAmount",
];
export const creditOverviewPurchaseJson = `jsonb_build_object(${purchaseColumns
	.map(column => `'${column}', purchase."${column}"`)
	.join(", ")})`;

/**
 * Only the refund columns the finance replay reads (currency and the full-row remainder are not
 * consumed). `creditCardId` comes from the purchase. Audited in credit-overview-purchase-fields.integration.test.ts.
 */
const refundColumns = [
	"amount",
	"canceledInstallmentNumbers",
	"cancellationEligible",
	"createdAt",
	"creditDate",
	"deletedAt",
	"externalId",
	"id",
	"policy",
	"purchaseId",
	"statementId",
	"time",
	"updatedAt",
];
export const creditOverviewRefundJson = `jsonb_build_object(${refundColumns
	.map(column => `'${column}', refund."${column}"`)
	.join(", ")}, 'creditCardId', purchase."creditCardId")`;

/** Only the charge columns the finance replay reads; `creditCardId` comes from the statement. */
const chargeColumns = [
	"amount",
	"chargeDate",
	"description",
	"externalId",
	"id",
	"isSettled",
	"settledByPurchaseId",
	"statementId",
	"time",
];
export const creditOverviewChargeJson = `jsonb_build_object(${chargeColumns
	.map(column => `'${column}', charge."${column}"`)
	.join(", ")}, 'creditCardId', statement."creditCardId")`;

/**
 * Binds `$1` to the viewer, `$2` to `view.ownerIds` (see `scopeValues`). Cards come from the scoped
 * accounts; every dependent row belongs to those cards, payments to the card owner.
 */
export const creditOverviewSqlFor = (view: ViewContext) => `
WITH visible_cards AS (
  SELECT card.*, account."userId", account."institutionId", institution."creditRefundSameStatementPolicy" AS "sameStatementRefundPolicy", institution."creditRefundLaterStatementPolicy" AS "laterStatementRefundPolicy", COALESCE(institution."creditInstallmentRemainderOnFirst", false) AS "installmentRemainderOnFirst", COALESCE(institution."creditStatementClosingInclusive", false) AS "statementClosingInclusive"
  FROM "CreditCard" card
  JOIN "FinancialAccount" account ON account."id" = card."financialAccountId"
  LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
  WHERE ${accountScopeSql(view, "account", { actor: "$1", owners: "$2" })} AND NOT account."isHidden"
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
SELECT 'card' AS kind, jsonb_build_object(
  'currency', card."currency", 'creditLimit', card."creditLimit", 'excludeFromTotals', card."excludeFromTotals",
  'calendarHistory', card."calendarHistory", 'dueDay', card."dueDay", 'statementDay', card."statementDay",
  'financialAccountId', card."financialAccountId", 'id', card."id",
  'ignoreStatementsBefore', card."ignoreStatementsBefore", 'institutionId', card."institutionId",
  'institutionName', COALESCE(account."institutionAlias", institution."name"), 'name', account."name", 'sameStatementRefundPolicy', card."sameStatementRefundPolicy", 'laterStatementRefundPolicy', card."laterStatementRefundPolicy",
  'statementClosingInclusive', card."statementClosingInclusive",
  'installmentRemainderOnFirst', card."installmentRemainderOnFirst",
  'workingDueDate', ${workingDueDateSql("account")}
) AS data
FROM visible_cards card
JOIN "FinancialAccount" account ON account."id" = card."financialAccountId"
LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
UNION ALL
SELECT 'statement', jsonb_build_object(
  'creditCardId', statement."creditCardId", 'dueDate', statement."dueDate", 'id', statement."id",
  'paidAmount', statement."paidAmount", 'statementDate', statement."statementDate",
  'manualTotalAmount', statement."manualTotalAmount", 'totalAmount', statement."totalAmount", 'isPaid', statement."isPaid", 'isFullySynced', statement."isFullySynced"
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
UNION ALL
SELECT 'refund', ${creditOverviewRefundJson}
FROM "CreditRefundRecord" refund
JOIN "CreditPurchaseRecord" purchase ON purchase."id" = refund."purchaseId"
JOIN visible_cards card ON card."id" = purchase."creditCardId"
UNION ALL
SELECT 'charge', ${creditOverviewChargeJson}
FROM "CreditStatementCharge" charge
JOIN "CreditCardStatement" statement ON statement."id" = charge."statementId"
JOIN visible_cards card ON card."id" = statement."creditCardId"
UNION ALL
SELECT 'payment', jsonb_build_object(
  'amount', payment."amount", 'paymentAmount', payment."paymentAmount", 'bookingCurrency', payment."bookingCurrency", 'conversionSource', payment."conversionSource", 'creditCardId', payment."paymentCreditCardId", 'date', payment."date", 'id', payment."id"
)
FROM "Transaction" payment
JOIN visible_cards card ON card."id" = payment."paymentCreditCardId"
WHERE payment."userId" = card."userId"`;
const asDate = (value: unknown) => new Date(`${String(value).slice(0, 10)}T12:00:00`);
const asDateKey = (value: unknown) => String(value).slice(0, 10);
const asTimestamp = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value));
const groupByCard = (rows: CreditOverviewRow[], kind: string) => {
	const grouped = new Map<string, Record<string, unknown>[]>();
	for (const row of rows) {
		if (row.kind !== kind) continue;
		const cardId = String(row.data.creditCardId);
		const group = grouped.get(cardId) ?? [];
		group.push(row.data);
		grouped.set(cardId, group);
	}
	return grouped;
};

export function replayOverviewStatements(
	userId: string,
	cards: CreditOverviewCard[],
	rows: CreditOverviewRow[],
	asOf: string,
	recurrences: RecurrenceDefinition[] = [],
	through = asOf,
	occurrences: Array<{ recurrenceId: string; date: string }> = [],
	projectedPaymentAmounts?: Map<string, number>,
	convert?: RecurrenceMoneyConverter,
): CreditOverviewStatement[] {
	const purchasesByCard = groupByCard(rows, "purchase");
	const installmentsByCard = groupByCard(rows, "installment");
	const refundsByCard = groupByCard(rows, "refund");
	const chargesByCard = groupByCard(rows, "charge");
	const statementsByCard = groupByCard(rows, "statement");
	const paymentsByCard = groupByCard(rows, "payment");
	return cards.flatMap(card => {
		const purchases = (purchasesByCard.get(card.id) ?? []).map(row => ({
			...row,
			createdAt: asTimestamp(row.createdAt),
			debtSplitRule: null,
			installmentAmountsCents: (row.installmentAmounts as unknown[]).map(amount =>
				moneyCents(Number(amount), 1, card.currency),
			),
			installmentImportedNumbers: (row.importedNumbers as unknown[]).map(Number),
			installmentStatementDates: (row.statementDates as Array<Record<string, unknown> | null>).map(
				dates =>
					dates
						? { dueDate: asDateKey(dates.dueDate), statementDate: asDateKey(dates.statementDate) }
						: null,
			),
			purchaseDate: asDateKey(row.purchaseDate),
			recurrenceOccurrenceDate: row.recurrenceOccurrenceDate
				? asDateKey(row.recurrenceOccurrenceDate)
				: null,
			tags: [],
			totalAmountCents: moneyCents(Number(row.totalAmount), 1, card.currency),
			updatedAt: asTimestamp(row.updatedAt),
		})) as unknown as BookPurchase[];
		const book: CreditBook = {
			card: {
				calendarHistory: card.calendarHistory,
				currency: card.currency ?? "BRL",
				dueDay: Number(card.dueDay),
				id: card.id,
				ignoreStatementsBefore: card.ignoreStatementsBefore
					? asDateKey(card.ignoreStatementsBefore)
					: null,
				installmentRemainderOnFirst: card.installmentRemainderOnFirst ?? false,
				institutionId: card.institutionId,
				laterStatementRefundPolicy: card.laterStatementRefundPolicy ?? null,
				sameStatementRefundPolicy: card.sameStatementRefundPolicy ?? null,
				statementClosingInclusive: card.statementClosingInclusive ?? false,
				statementDay: Number(card.statementDay),
				userId,
				workingDueDate: Boolean(card.workingDueDate),
			},
			charges: (chargesByCard.get(card.id) ?? []).map(row => ({
				amountCents: moneyCents(Number(row.amount), 1, card.currency),
				chargeDate: asDateKey(row.chargeDate),
				description: String(row.description),
				externalId: row.externalId as string | null,
				id: String(row.id),
				isSettled: Boolean(row.isSettled),
				settledByPurchaseId: row.settledByPurchaseId as string | null,
				statementId: String(row.statementId),
				time: row.time as string | null,
			})),
			installments: (installmentsByCard.get(card.id) ?? []).map(row => ({
				amountCents: moneyCents(Number(row.amount), 1, card.currency),
				hasImportedAmount: Boolean(row.hasImportedAmount),
				id: String(row.id),
				isSettled: Boolean(row.isSettled),
				number: Number(row.number),
				occurrenceDate: asDateKey(row.occurrenceDate),
				purchaseId: String(row.purchaseId),
				settledByPurchaseId: row.settledByPurchaseId as string | null,
				statementId: String(row.statementId),
			})),
			payments: (paymentsByCard.get(card.id) ?? []).map(row => ({
				amount: cardPaymentAmount(
					{
						amount: Number(row.amount),
						bookingCurrency: row.bookingCurrency as string | null,
						conversionSource: row.conversionSource as string | null,
						paymentAmount: row.paymentAmount == null ? null : Number(row.paymentAmount),
					},
					card.currency,
				),
				date: asDateKey(row.date),
				id: String(row.id),
			})),
			purchases,
			refunds: (refundsByCard.get(card.id) ?? []).map(row => ({
				amountCents: moneyCents(Number(row.amount), 1, card.currency),
				canceledInstallmentNumbers:
					(row.canceledInstallmentNumbers as number[] | undefined) ?? undefined,
				cancellationEligible: Boolean(row.cancellationEligible),
				createdAt: asTimestamp(row.createdAt),
				creditDate: asDateKey(row.creditDate),
				creditStatementId: String(row.statementId),
				deletedAt: row.deletedAt ? asTimestamp(row.deletedAt) : null,
				externalId: row.externalId as string | null,
				id: String(row.id),
				policy: row.policy as CreditBook["refunds"][number]["policy"],
				purchaseId: String(row.purchaseId),
				time: row.time as string | null,
				updatedAt: asTimestamp(row.updatedAt),
			})),
			statements: (statementsByCard.get(card.id) ?? []).map(row => ({
				creditCardId: card.id,
				dueDate: asDateKey(row.dueDate),
				id: String(row.id),
				isFullySynced: Boolean(row.isFullySynced),
				isPaid: Boolean(row.isPaid),
				manualTotalAmount: row.manualTotalAmount == null ? null : Number(row.manualTotalAmount),
				paidAmount: Number(row.paidAmount),
				statementDate: asDateKey(row.statementDate),
				totalAmount: Number(row.totalAmount),
			})),
		};
		const recurringPayments = recurringCardPaymentAmounts(book);
		for (const payment of paymentsByCard.get(card.id) ?? [])
			payment.recurringAmount = recurringPayments.get(String(payment.id)) ?? 0;
		const projectionFrom =
			asOf < through
				? new Date(new Date(`${asOf}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10)
				: asOf;
		const projectedBook = projectRecurrenceCreditBook(
			book,
			recurrences,
			projectionFrom,
			through,
			occurrences,
			convert,
		);
		if (projectedPaymentAmounts)
			for (const [id, amount] of recurringCardPaymentAmounts(projectedBook))
				projectedPaymentAmounts.set(id, amount);
		const statements =
			asOf < through
				? forecastCardPayments(projectedBook, projectionFrom, through)
				: replayCreditBook(projectedBook, asOf).statements;
		return statements.map(statement => ({
			...statement,
			dueDate: asDate(statement.dueDate),
			statementDate: asDate(statement.statementDate),
		})) as CreditOverviewStatement[];
	});
}
