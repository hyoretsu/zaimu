import { transactionPageDates } from "@zaimu/finance/transaction-page-dates";
import { getAccountBalancesAtDates } from "~/modules/accounts/application/get-monetary-balances-at-dates";
import { dailyBalanceSummary } from "~/modules/accounts/domain/daily-balance-summary";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import { getCreditPurchaseSyncStatus } from "~/modules/creditCards/domain/credit-purchase-sync-status";
import { ensureCurrencyRates } from "~/modules/currencies/infra/currency-exchange";
import { getDebtSplitReturns } from "~/modules/debts/application/debt-splits";
import {
	accessSql,
	accountScopeSql,
	linkedTwinHiddenSql,
	movementScopeSql,
	type ScopeParams,
} from "~/modules/sharing/application/shared-scope";
import { getTagsByEntity, tagEntityType } from "~/modules/tags/application/tag-assignments";
import { HttpException } from "~/shared/errors";
import { db, queryRaw, queryRawDecimal, queryRows } from "~/shared/infra/sql";

interface ListTransactionsPageInput {
	cursor?: string;
	endDate?: string;
	financialAccountId?: string;
	limit?: number;
	search?: string;
	source?: "CREDIT_CARD" | "FINANCIAL_ACCOUNT";
	startDate?: string;
	tag?: string;
	type?: "EXPENSE" | "INCOME" | "REFUND" | "TRANSFER";
	visibility?: "hidden" | "visible";
}

export interface TransactionCursorPayload {
	createdAt: string;
	date: string;
	filterHash: string;
	id: string;
	sourceRank: number;
}

interface TransactionSummaryRow {
	[key: string]: unknown;
	access: "EDIT" | "OWNER" | "VIEW";
	amount: string;
	createdAt: Date;
	cursorCreatedAt: string;
	cursorDate: string;
	creditCardId: null | string;
	creditCardName: null | string;
	creditCardStatementDate: Date | null;
	paymentCreditCardId: null | string;
	currentInstallment: number | null;
	date: Date;
	description: null | string;
	destinationAccountRewardsKind: null | string;
	destinationAccountType: null | string;
	destinationFinancialAccountId: null | string;
	destinationNetworkId: null | string;
	destinationName: null | string;
	counterpartAccountName: null | string;
	counterpartAccountType: null | string;
	counterpartFinancialAccountId: null | string;
	counterpartTransactionId: null | string;
	linkedByUserId: null | string;
	counterpartOwnerId: null | string;
	counterpartOwnerImage: null | string;
	counterpartOwnerName: null | string;
	hasRefund: boolean;
	id: string;
	installmentAmount: null | number;
	installments: number | null;
	isHidden: boolean;
	isRefund: boolean;
	originAccountRewardsKind: null | string;
	originAccountType: null | string;
	originFinancialAccountId: null | string;
	originNetworkId: null | string;
	originName: null | string;
	ownerId: string;
	parentId: null | string;
	recurrenceId: null | string;
	refundOfPurchaseId: null | string;
	source: "CREDIT_CARD" | "FINANCIAL_ACCOUNT";
	sourceName: null | string;
	sourceRank: number;
	statementId: null | string;
	storeName: null | string;
	time: null | string;
	type: "EXPENSE" | "INCOME" | "REFUND" | "TRANSFER";
}

export const transactionPageFilterHash = (
	input: ListTransactionsPageInput,
	userId?: string,
	view?: Pick<ViewContext, "includeShared" | "key">,
) =>
	new Bun.CryptoHasher("sha256")
		.update(
			JSON.stringify({
				endDate: input.endDate ?? null,
				financialAccountId: input.financialAccountId ?? null,
				search: input.search?.trim() ?? null,
				source: input.source ?? null,
				startDate: input.startDate ?? null,
				tag: input.tag ?? null,
				type: input.type ?? null,
				userId: userId ?? null,
				...(view?.includeShared ? { view: view.key } : {}),
				visibility: input.visibility ?? null,
			}),
		)
		.digest("hex");

export const encodeTransactionCursor = (cursor: TransactionCursorPayload) =>
	Buffer.from(JSON.stringify(cursor)).toString("base64url");

export const decodeTransactionCursor = (
	cursor: string | undefined,
	expectedFilterHash: string,
): TransactionCursorPayload | null => {
	if (!cursor) return null;
	try {
		const parsed = JSON.parse(
			Buffer.from(cursor, "base64url").toString("utf8"),
		) as TransactionCursorPayload;
		if (
			!parsed.id ||
			!parsed.date ||
			!parsed.createdAt ||
			!Number.isInteger(parsed.sourceRank) ||
			parsed.filterHash !== expectedFilterHash ||
			Number.isNaN(Date.parse(parsed.date)) ||
			Number.isNaN(Date.parse(parsed.createdAt))
		)
			throw new Error("invalid cursor");
		return parsed;
	} catch {
		throw new HttpException("Cursor inválido para estes filtros", 400);
	}
};

const scopeParams: ScopeParams = { actor: "$1", owners: "$15" };
const hiddenAccountName = "Conta não compartilhada";

/** Keeps `expression` only for accounts the view can see; other owners' accounts are masked. */
const maskedAccount = (
	view: ViewContext,
	alias: string,
	expression: string,
	hidden = `'${hiddenAccountName}'`,
) =>
	view.includeShared
		? `CASE WHEN ${alias}."id" IS NULL OR ${accountScopeSql(view, alias, scopeParams)} THEN ${expression} ELSE ${hidden} END`
		: expression;

/** CreditConsumption rows carry the purchase id; shared scope is evaluated on the purchase record. */
const purchaseScope = (view: ViewContext, alias: string) =>
	view.includeShared
		? `${alias}."purchaseId" IN (SELECT scoped_purchase."id" FROM "CreditPurchaseRecord" scoped_purchase WHERE ${movementScopeSql(view, "scoped_purchase", scopeParams, "CREDIT_PURCHASE")})`
		: movementScopeSql(view, alias, scopeParams, "CREDIT_PURCHASE");

const buildListSql = (view: ViewContext) => {
	const originName = maskedAccount(
		view,
		"origin",
		`COALESCE(origin."name", origin."institutionAlias", origin_institution."name")`,
	);
	const destinationName = maskedAccount(
		view,
		"destination",
		`COALESCE(destination."name", destination."institutionAlias", destination_institution."name")`,
	);
	const paymentName = maskedAccount(
		view,
		"payment_account",
		`COALESCE(payment_account."name", payment_account."institutionAlias", payment_institution."name")`,
	);
	const purchaseAccountName = maskedAccount(
		view,
		"account",
		`COALESCE(account."name", institution."name", 'Cartão de crédito')`,
	);
	const access = (alias: string, entity: string) =>
		view.includeShared ? accessSql(alias, entity, scopeParams) : `'OWNER'`;
	const nullable = (alias: string, expression: string) => maskedAccount(view, alias, expression, "NULL");
	return `
WITH combined AS (
  SELECT
    t."id", t."amount"::numeric AS "amount", t."currency", t."bookingCurrency", t."destinationAmount", t."destinationCurrency", t."conversionSource", t."originalAmount", t."fees", t."exchangeRate", t."bookingCurrency" AS "targetCurrency", t."date", t."time"::text AS "time",
    t."description", t."storeName", t."isHidden", t."type"::text AS "type",
    t."createdAt", t."userId" AS "ownerId", ${access("t", "Transaction")} AS "access",
    t."originFinancialAccountId", t."destinationFinancialAccountId",
    t."originNetworkId", t."destinationNetworkId",
    origin."type"::text AS "originAccountType", destination."type"::text AS "destinationAccountType",
    origin_rewards."kind"::text AS "originAccountRewardsKind",
    destination_rewards."kind"::text AS "destinationAccountRewardsKind",
    ${originName} AS "originName",
    ${destinationName} AS "destinationName",
    t."counterpartFinancialAccountId", t."counterpartTransactionId", t."linkedByUserId",
    ${nullable("counterpart", `counterpart."type"::text`)} AS "counterpartAccountType",
    ${nullable("counterpart", `COALESCE(counterpart."name", counterpart."institutionAlias", counterpart_institution."name")`)} AS "counterpartAccountName",
    counterpart."userId" AS "counterpartOwnerId",
    counterpart_owner."name" AS "counterpartOwnerName",
    counterpart_owner."image" AS "counterpartOwnerImage",
    t."recurrenceId", t."paymentCreditCardId",
    NULL::date AS "creditCardStatementDate",
    payment_card."id" AS "creditCardId",
    ${paymentName} AS "creditCardName",
    CASE WHEN t."type" <> 'TRANSFER'
      AND COALESCE(destination."type", origin."type") = 'CREDIT_CARD'
      AND t."recurrenceId" IS NULL
      THEN 'CREDIT_CARD' ELSE 'FINANCIAL_ACCOUNT' END AS "source",
    CASE WHEN t."type" = 'INCOME' THEN ${destinationName}
      ELSE ${originName} END AS "sourceName",
    NULL::boolean AS "isRefund",
    NULL::boolean AS "hasRefund", NULL::text AS "refundOfPurchaseId", NULL::smallint AS "currentInstallment",
    NULL::smallint AS "installments", NULL::numeric AS "installmentAmount", NULL::text AS "parentId",
    NULL::text AS "statementId", 0 AS "sourceRank",
    concat_ws(' ', t."amount"::text,
      concat('R$ ', translate(to_char(t."amount", 'FM999,999,999,990.00'), ',.', '.,')),
      to_char(t."date", 'DD/MM/YYYY'), to_char(t."date", 'YYYY-MM-DD'), t."time"::text,
      t."description", t."storeName",
      CASE t."type" WHEN 'INCOME' THEN 'Entrada' WHEN 'EXPENSE' THEN 'Saída'
        WHEN 'TRANSFER' THEN 'Transferência' ELSE 'Reembolso' END,
      CASE WHEN t."isHidden" THEN 'Oculta' ELSE 'Visível' END,
      ${nullable("origin", `origin."name"`)}, ${nullable("origin", `origin."institutionAlias"`)}, ${nullable("origin", `origin_institution."name"`)},
      ${nullable("destination", `destination."name"`)}, ${nullable("destination", `destination."institutionAlias"`)}, ${nullable("destination", `destination_institution."name"`)},
      ${nullable("payment_account", `payment_account."name"`)}, ${nullable("payment_account", `payment_account."institutionAlias"`)}, ${nullable("payment_account", `payment_institution."name"`)},
      CASE WHEN debt_split."id" IS NOT NULL THEN 'Dívida' END,
      (SELECT string_agg(concat_ws(' ', person."name", participant."description"), ' ')
       FROM "DebtSplitParticipant" participant
       JOIN "DebtPerson" person ON person."id" = participant."debtPersonId"
       WHERE participant."debtSplitId" = debt_split."id"),
      (SELECT string_agg(assignment."tag", ' ') FROM "TagAssignment" assignment
       WHERE assignment."entityType" = 'TRANSACTION' AND assignment."entityId" = t."id")) AS search_text
  FROM "Transaction" t
  LEFT JOIN "FinancialAccount" origin ON origin."id" = t."originFinancialAccountId"
  LEFT JOIN "FinancialInstitution" origin_institution ON origin_institution."id" = origin."institutionId"
  LEFT JOIN "RewardsAccount" origin_rewards ON origin_rewards."financialAccountId" = origin."id"
  LEFT JOIN "FinancialAccount" destination ON destination."id" = t."destinationFinancialAccountId"
  LEFT JOIN "FinancialInstitution" destination_institution ON destination_institution."id" = destination."institutionId"
  LEFT JOIN "RewardsAccount" destination_rewards ON destination_rewards."financialAccountId" = destination."id"
  LEFT JOIN "FinancialAccount" counterpart ON counterpart."id" = t."counterpartFinancialAccountId"
  LEFT JOIN "FinancialInstitution" counterpart_institution ON counterpart_institution."id" = counterpart."institutionId"
  LEFT JOIN "user" counterpart_owner ON counterpart_owner."id" = counterpart."userId"
  LEFT JOIN "CreditCard" payment_card ON payment_card."id" = t."paymentCreditCardId"
  LEFT JOIN "FinancialAccount" payment_account ON payment_account."id" = payment_card."financialAccountId"
  LEFT JOIN "FinancialInstitution" payment_institution ON payment_institution."id" = payment_account."institutionId"
  LEFT JOIN "DebtSplit" debt_split ON debt_split."transactionId" = t."id" AND debt_split."userId" = t."userId"
  WHERE ${movementScopeSql(view, "t", scopeParams, "TRANSACTION")}${linkedTwinHiddenSql(view, "t", scopeParams)}

  UNION ALL

  SELECT
    purchase."id", abs(purchase."totalAmount")::numeric AS "amount", purchase_record."currency", purchase_record."bookingCurrency", NULL::numeric AS "destinationAmount", NULL::text AS "destinationCurrency", NULL::text AS "conversionSource", purchase_record."originalAmount", CASE WHEN jsonb_typeof(purchase_record."fees"::jsonb) = 'array' AND jsonb_array_length(purchase_record."fees"::jsonb) > 0 THEN purchase_record."fees" WHEN COALESCE(purchase_record."feeAmount", 0) > 0 THEN json_build_array(json_build_object('amount', purchase_record."feeAmount", 'name', COALESCE(NULLIF(purchase_record."feeDescription", ''), 'Taxa'), 'type', 'FIXED')) ELSE purchase_record."fees" END AS "fees", purchase_record."exchangeRate", card."currency" AS "targetCurrency", purchase."purchaseDate" AS "date",
    purchase."time"::text AS "time", purchase."description", purchase."storeName", false AS "isHidden",
    CASE WHEN purchase."isRefund" THEN 'REFUND' ELSE 'EXPENSE' END AS "type",
    purchase."createdAt", purchase."userId" AS "ownerId", ${access("purchase_record", "CreditPurchaseRecord")} AS "access",
    account."id" AS "originFinancialAccountId", NULL::text AS "destinationFinancialAccountId",
    NULL::text AS "originNetworkId", NULL::text AS "destinationNetworkId",
    'CREDIT_CARD' AS "originAccountType", NULL::text AS "destinationAccountType",
    NULL::text AS "originAccountRewardsKind", NULL::text AS "destinationAccountRewardsKind",
    ${purchaseAccountName} AS "originName",
    NULL::text AS "destinationName",
    NULL::text AS "counterpartFinancialAccountId", NULL::text AS "counterpartTransactionId", NULL::text AS "linkedByUserId", NULL::text AS "counterpartAccountType", NULL::text AS "counterpartAccountName", NULL::text AS "counterpartOwnerId",
    NULL::text AS "counterpartOwnerName", NULL::text AS "counterpartOwnerImage",
    purchase."recurrenceId", NULL::text AS "paymentCreditCardId",
    statement."statementDate" AS "creditCardStatementDate", card."id" AS "creditCardId",
    ${purchaseAccountName} AS "creditCardName",
    'CREDIT_CARD' AS "source", ${purchaseAccountName} AS "sourceName",
    purchase."isRefund",
    EXISTS (SELECT 1 FROM "CreditRefundRecord" refund WHERE refund."purchaseId" = purchase."purchaseId" AND refund."deletedAt" IS NULL) AS "hasRefund",
    purchase."refundOfPurchaseId", purchase."currentInstallment", purchase."installments",
    purchase."installmentAmount", purchase."parentId", purchase."statementId", 1 AS "sourceRank",
    concat_ws(' ', purchase."totalAmount"::text,
      concat('R$ ', translate(to_char(abs(purchase."totalAmount"), 'FM999,999,999,990.00'), ',.', '.,')),
      to_char(purchase."purchaseDate", 'DD/MM/YYYY'), to_char(purchase."purchaseDate", 'YYYY-MM-DD'),
      purchase."time"::text, purchase."description", purchase."storeName",
      CASE WHEN purchase."isRefund" THEN 'Reembolso' ELSE 'Saída' END,
      ${nullable("account", `account."name"`)}, ${nullable("account", `institution."name"`)}, purchase."feeDescription", purchase."feeAmount"::text,
      to_char(statement."statementDate", 'MM/YYYY'), purchase."installments"::text,
      CASE WHEN purchase."installments" IS NOT NULL THEN concat(purchase."installments", 'x') END,
      purchase."installmentAmount"::text,
      CASE WHEN debt_split."id" IS NOT NULL THEN 'Dívida' END,
      (SELECT string_agg(concat_ws(' ', person."name", participant."description"), ' ')
       FROM "DebtSplitParticipant" participant
       JOIN "DebtPerson" person ON person."id" = participant."debtPersonId"
       WHERE participant."debtSplitId" = debt_split."id"),
      (SELECT string_agg(assignment."tag", ' ') FROM "TagAssignment" assignment
       WHERE assignment."entityType" = 'CREDIT_PURCHASE' AND assignment."entityId" = purchase."purchaseId")) AS search_text
  FROM "CreditConsumption" purchase
  LEFT JOIN "CreditPurchaseRecord" purchase_record ON purchase_record."id"=purchase."purchaseId"
  LEFT JOIN "CreditCardStatement" statement ON statement."id" = purchase."statementId"
  JOIN "CreditCard" card ON card."id" = purchase."creditCardId"
  JOIN "FinancialAccount" account ON account."id" = card."financialAccountId"
  LEFT JOIN "FinancialInstitution" institution ON institution."id" = account."institutionId"
  LEFT JOIN "DebtSplit" debt_split ON debt_split."creditPurchaseId" = purchase."id" AND debt_split."userId" = purchase."userId"
  WHERE ${purchaseScope(view, "purchase")} AND purchase."currentInstallment" = 1
)
-- Preserve the database's timestamp without time zone for the next page boundary.
SELECT combined.*, to_char("date", 'YYYY-MM-DD') AS "cursorDate",
  to_char("createdAt", 'YYYY-MM-DD HH24:MI:SS.MS') AS "cursorCreatedAt"
FROM combined
WHERE ($2::date IS NULL OR "date" >= $2::date)
  AND ($3::date IS NULL OR "date" <= $3::date)
  AND ($4::text IS NULL OR "type" = $4::text)
  AND ($5::text IS NULL OR EXISTS (
    SELECT 1 FROM "TagAssignment" assignment
    WHERE assignment."entityId" = CASE WHEN combined."sourceRank"=0 THEN combined."id" ELSE COALESCE((SELECT "purchaseId" FROM "CreditEntryReference" WHERE "id"=combined."id"),combined."id") END AND assignment."tag" = $5::text
      AND assignment."entityType" = CASE WHEN combined."sourceRank" = 0 THEN 'TRANSACTION' ELSE 'CREDIT_PURCHASE' END
  ))
  AND ($6::text IS NULL OR "originFinancialAccountId" = $6::text OR "destinationFinancialAccountId" = $6::text)
  AND ($7::text IS NULL OR ($7::text = 'hidden' AND "isHidden") OR ($7::text = 'visible' AND NOT "isHidden"))
  AND ($8::text IS NULL OR "source" = $8::text)
  AND ($9::text IS NULL OR public.normalize_search(search_text) LIKE '%' || public.normalize_search($9::text) || '%')
  AND ($10::date IS NULL OR ("date", "createdAt", "sourceRank", "id") < ($10::date, $11::timestamp, $12::integer, $13::text))
ORDER BY "date" DESC, "createdAt" DESC, "sourceRank" DESC, "id" DESC
LIMIT $14`;
};

/**
 * Rows mix transaction and credit-purchase columns, so most optional keys are NULL on any given row.
 * The client reads every optional field through `??`/truthiness (local rows already omit them), hence null
 * placeholders are not serialized.
 */
const omitNullish = <Row extends Record<string, unknown>>(row: Row) =>
	Object.fromEntries(
		Object.entries(row).filter(([, value]) => value !== null && value !== undefined),
	) as Row;

/** Items per calendar day, keeping page order; replaces one full scan of the page per day. */
export const groupItemsByDate = <Item extends { date: Date }>(items: readonly Item[]) => {
	const byDate = new Map<string, Item[]>();
	for (const item of items) {
		const key = item.date.toISOString().slice(0, 10);
		const group = byDate.get(key);
		if (group) group.push(item);
		else byDate.set(key, [item]);
	}
	return byDate;
};

export async function listTransactionsPage(
	userId: string,
	input: ListTransactionsPageInput,
	view: ViewContext = ownView(userId),
) {
	const limit = Math.min(input.limit ?? 50, 100);
	const currentFilterHash = transactionPageFilterHash(input, userId, view);
	const listSql = buildListSql(view);
	const cursor = decodeTransactionCursor(input.cursor, currentFilterHash);
	// rc22's public SQL builder supports lateral joins, but exposes no UNION ALL API.
	// Keep one combined query so both sources share stable keyset ordering and limit.
	let sql = input.search?.trim()
		? listSql
		: listSql.replace(/ {4}concat_ws\(' ',[\s\S]*?\) AS search_text/g, "NULL::text AS search_text");
	if (!input.search?.trim() && !input.tag && !input.source) {
		const candidates = `WITH candidates AS MATERIALIZED (
			SELECT * FROM (
				SELECT t."id", t."date", t."createdAt", 0 AS "sourceRank"
				FROM "Transaction" t WHERE ${movementScopeSql(view, "t", scopeParams, "TRANSACTION")}${linkedTwinHiddenSql(view, "t", scopeParams)}
				AND ($2::date IS NULL OR t."date">=$2) AND ($3::date IS NULL OR t."date"<=$3)
				AND ($4::text IS NULL OR t."type"::text=$4)
				AND ($6::text IS NULL OR t."originFinancialAccountId"=$6 OR t."destinationFinancialAccountId"=$6)
				AND ($7::text IS NULL OR t."isHidden"=($7='hidden'))
				UNION ALL
				SELECT p."id", p."purchaseDate", p."createdAt", 1
				FROM "CreditConsumption" p JOIN "CreditCard" c ON c."id"=p."creditCardId"
				WHERE ${purchaseScope(view, "p")} AND p."currentInstallment"=1
				AND ($2::date IS NULL OR p."purchaseDate">=$2) AND ($3::date IS NULL OR p."purchaseDate"<=$3)
				AND ($4::text IS NULL OR CASE WHEN p."isRefund" THEN 'REFUND' ELSE 'EXPENSE' END=$4)
				AND ($6::text IS NULL OR c."financialAccountId"=$6)
				AND ($7::text IS NULL OR $7='visible')
			) entries
			WHERE ($10::date IS NULL OR ("date", "createdAt", "sourceRank", "id") < ($10::date, $11::timestamp, $12::integer, $13::text))
			ORDER BY "date" DESC, "createdAt" DESC, "sourceRank" DESC, "id" DESC LIMIT $14
		), combined AS (`;
		sql = sql
			.replace("WITH combined AS (", candidates)
			.replace(
				'FROM "Transaction" t\n',
				'FROM "Transaction" t JOIN candidates candidate ON candidate."id"=t."id" AND candidate."sourceRank"=0\n',
			)
			.replace(
				'FROM "CreditConsumption" purchase\n',
				'FROM "CreditConsumption" purchase JOIN candidates candidate ON candidate."id"=purchase."id" AND candidate."sourceRank"=1\n',
			);
	}
	const rows = await queryRawDecimal<TransactionSummaryRow>(sql, [
		userId,
		input.startDate ?? null,
		input.endDate ?? null,
		input.type ?? null,
		input.tag ?? null,
		input.financialAccountId ?? null,
		input.visibility ?? null,
		input.source ?? null,
		input.search?.trim() || null,
		cursor?.date ?? null,
		cursor?.createdAt ?? null,
		cursor?.sourceRank ?? null,
		cursor?.id ?? null,
		limit + 1,
		view.ownerIds,
	]);
	const hasMore = rows.length > limit;
	const page = rows.slice(0, limit);
	if (page.length === 0 && transactionPageDates([], input).length === 0)
		return { days: [], hasMore: false, nextCursor: null };
	const dates = transactionPageDates(
		page.map(row => row.date.toISOString().slice(0, 10)),
		input,
	);
	const transactionIds = page.filter(row => row.sourceRank === 0).map(row => row.id);
	const purchaseIds = page.filter(row => row.sourceRank === 1).map(row => row.id);
	// None of these reads depends on another: run them together, including the per-day balances.
	const [
		transactionTags,
		purchaseTags,
		externalReferences,
		purchaseInstallments,
		transactionDebtSplits,
		purchaseDebtSplits,
		detachedRows,
		accountBalances,
	] = await Promise.all([
		getTagsByEntity(tagEntityType.transaction, transactionIds),
		getTagsByEntity(tagEntityType.creditPurchase, purchaseIds),
		transactionIds.length
			? queryRows(
					db.sql.public.TransactionExternalReference.select("transactionId", "externalId")
						.where((fields, functions) => functions.in(fields.transactionId, transactionIds))
						.build(),
				)
			: [],
		// CreditEntry is a compatibility UNION view absent from the rc22 contract namespace.
		// Preserve its cancellation/refund semantics rather than querying only installment rows.
		queryRaw<{
			id: string;
			parentId: string | null;
			hasImportedAmount: boolean;
			installments: number;
			statementDate: Date;
		}>(
			`SELECT p."id",p."parentId",p."hasImportedAmount",p."installments",s."statementDate" FROM "CreditEntry" p JOIN "CreditCardStatement" s ON s."id"=p."statementId" WHERE p."purchaseId"=ANY($1)`,
			[purchaseIds],
		),
		getDebtSplitReturns(
			"transactionId",
			page.filter(row => row.sourceRank === 0).map(row => ({ amount: Number(row.amount), id: row.id })),
		),
		getDebtSplitReturns(
			"creditPurchaseId",
			page.filter(row => row.sourceRank === 1).map(row => ({ amount: Number(row.amount), id: row.id })),
		),
		transactionIds.length
			? queryRows(
					db.sql.public.DetachedFinancialRecord.select("entityId", "kind")
						.where((fields, functions) =>
							functions.and(
								functions.eq(fields.entityType, "Transaction"),
								functions.in(fields.entityId, transactionIds),
								functions.in(fields.userId, view.ownerIds),
							),
						)
						.build(),
				)
			: [],
		getAccountBalancesAtDates(
			userId,
			dates.map(date => new Date(`${date}T12:00:00`)),
		),
		// One ensure per distinct day and currency pair, not per row.
		Promise.all(
			[
				...new Map(
					page
						.filter(
							row => row.currency && row.targetCurrency && row.currency !== row.targetCurrency,
						)
						.map(row => [
							`${row.date.toISOString().slice(0, 10)}:${row.currency}:${row.targetCurrency}`,
							row,
						]),
				).values(),
			].map(row => ensureCurrencyRates(row.date, String(row.currency), String(row.targetCurrency))),
		),
	]);
	const detachedKinds = new Map(detachedRows.map(row => [row.entityId, row.kind]));
	const externalIds = new Map<string, string[]>();
	for (const reference of externalReferences)
		externalIds.set(reference.transactionId, [
			...(externalIds.get(reference.transactionId) ?? []),
			reference.externalId,
		]);
	const purchaseSyncStatus = getCreditPurchaseSyncStatus(purchaseInstallments);
	const items = page.map(
		({
			sourceRank,
			cursorCreatedAt: _cursorCreatedAt,
			cursorDate: _cursorDate,
			search_text: _searchText,
			targetCurrency: _targetCurrency,
			...row
		}) => {
			const tags = (sourceRank === 0 ? transactionTags : purchaseTags).get(row.id) ?? [];
			const references = externalIds.get(row.id) ?? [];
			return omitNullish({
				...row,
				...(detachedKinds.has(row.id) ? { detachedKind: detachedKinds.get(row.id) } : {}),
				...(sourceRank === 1 ? purchaseSyncStatus.get(row.id) : {}),
				debtSplitSummary: (() => {
					const split = (sourceRank === 0 ? transactionDebtSplits : purchaseDebtSplits).get(row.id);
					return split
						? {
								ownerAmount: split.ownerAmount,
								participants: split.participants.map(participant => ({
									amount: participant.amount,
									debtPersonName: participant.debtPersonName,
								})),
							}
						: null;
				})(),
				isSynced: sourceRank === 0 ? references.length > 0 : purchaseSyncStatus.get(row.id)?.isSynced,
				tags,
			});
		},
	);
	const itemsByDate = groupItemsByDate(items);
	const last = page.at(-1);
	return {
		days: dates.map(date => ({
			date,
			...dailyBalanceSummary(accountBalances, date),
			transactions: itemsByDate.get(date) ?? [],
		})),
		hasMore,
		nextCursor:
			hasMore && last
				? encodeTransactionCursor({
						createdAt: last.cursorCreatedAt,
						date: last.cursorDate,
						filterHash: currentFilterHash,
						id: last.id,
						sourceRank: last.sourceRank,
					})
				: null,
	};
}
