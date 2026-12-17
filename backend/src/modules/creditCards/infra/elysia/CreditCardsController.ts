import {
	addBookRefund,
	anticipateBookInstallments,
	type CreditBook,
	ensureBookStatement,
	moneyCents,
	refinanceBookPurchase,
	removeBookPurchase,
	removeBookRefund,
	resizePurchaseCashback,
	resolveBookInstallment,
	setBookPurchaseStatement,
	setBookStatementAmount,
	updateBookPurchaseDate,
	updateBookStatementDates,
} from "@zaimu/finance/credit-book";
import {
	currentDateKey,
	currentPaymentStatement,
	normalizeCardCalendar,
	statementCutoffAfter,
	statementEntryKind,
} from "@zaimu/finance/credit-card";
import { assertImportedPurchaseEdit } from "@zaimu/finance/credit-purchase";
import { cardRuleValues } from "@zaimu/finance/institution-card-rules";
import { convertFixedSplitAtDate, currencyScale } from "@zaimu/finance/money";
import { businessNow } from "@zaimu/finance/time-zone";
import Elysia, { t } from "elysia";
import { resolveAccountAsset } from "~/modules/accounts/application/account-assets";
import { accountCardRules, cardRulesByAccount } from "~/modules/accounts/application/institution-card-rules";
import { setCardPayer } from "~/modules/accounts/application/payment-preferences";
import {
	assertBalanceAccountOwnership,
	assertCreditCardOwnership,
	requireEditableOwner,
	requireUserId,
	resolveCreateOwner,
} from "~/modules/auth";
import { requireViewContext } from "~/modules/auth/view-context";
import { associatePurchaseAsFee } from "~/modules/credit-card-imports/application/associate-purchase-as-fee";
import { resolveCardOwner } from "~/modules/creditCards/application/card-visibility";
import { rewardSnapshot } from "~/modules/creditCards/application/cashback-snapshot";
import { creditLimitOverview } from "~/modules/creditCards/application/credit-limit";
import {
	type CreditOverviewCard,
	type CreditOverviewRow,
	creditOverviewSqlFor,
	replayOverviewStatements,
} from "~/modules/creditCards/application/credit-overview";
import {
	distributePurchaseCents,
	mutateCreditBook,
	newBookPurchase,
	presentCreditBook,
	readCreditBook,
	resolveBookPurchase,
	transferCreditBookPurchase,
} from "~/modules/creditCards/application/normalized-credit-book";
import {
	createNormalizedRefund,
	deleteNormalizedRefund,
	editNormalizedRefund,
} from "~/modules/creditCards/application/normalized-refunds";
import {
	confirmSuggestedPayment,
	getPaymentSuggestions,
} from "~/modules/creditCards/application/payment-suggestions";
import { recalculateStatementPayments } from "~/modules/creditCards/application/statement-payments";
import { readStatementDetail, readStatementPage } from "~/modules/creditCards/application/statement-reads";
import {
	creditCardCurrency,
	CurrencyDTO,
	FinancialFeeDTO,
	resolveFinancialMoney,
} from "~/modules/currencies/application/financial-money";
import { ensureCurrencyRates } from "~/modules/currencies/infra/currency-exchange";
import { getDebtSplitReturn, linkPurchaseToDebt } from "~/modules/debts/application";
import { DebtSplitInputDTO } from "~/modules/debts/infra/elysia/DebtSplitsDTO";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import {
	accessSql,
	accountScopeSql,
	movementScopeSql,
	scopeValues,
	viewCacheParameters,
} from "~/modules/sharing/application/shared-scope";
import { resolveRestrictedStoreName } from "~/modules/stores/application/restricted-store";
import { TagList } from "~/modules/tags/infra/elysia/TagsDTO";
import { HttpException } from "~/shared/errors";
import { distributedCache } from "~/shared/infra/cache";
import { pickDeclared } from "~/shared/infra/elysia/pick-declared";
import { rejectLegacyFinancialFields } from "~/shared/infra/elysia/strict-json-body";
import {
	CreditCardStatementDetailReturn,
	CreditCardStatementReturn,
	CreditPurchaseReturn,
	TransactionReturn,
} from "~/shared/infra/elysia/transport-contracts";
import {
	db,
	executeStatement,
	queryFirst,
	queryRaw,
	queryRows,
	withRawTransaction,
	withTransaction,
} from "~/shared/infra/sql";
import { CreditBookViewDTO } from "./CreditBookDTO";
import { CreditCardOverviewReturn, CreditStatementPageReturn } from "./CreditCardReadReturn";
import { CreditPurchaseEditReturn } from "./CreditPurchaseEditReturn";
import {
	ConfirmPaymentSuggestionDTO,
	ConfirmPaymentSuggestionReturn,
	PaymentSuggestionReturn,
} from "./PaymentSuggestionsDTO";

const editableCardOwner = (cardId: string, actorId: string) =>
	requireEditableOwner("CreditCard", cardId, actorId, "Cartão não encontrado");
const StatementOwnerReturn = t.Object({ creditCardId: t.Nullable(t.String()) });

const statementColumns = [
	"id",
	"creditCardId",
	"statementDate",
	"dueDate",
	"totalAmount",
	"paidAmount",
	"isPaid",
	"isFullySynced",
	"createdAt",
	"updatedAt",
] as const;
const toCents = (amount: number | string) => Math.round(Number(amount) * 100);
function resolvePurchaseTime(value?: string | null) {
	return value === undefined ? businessNow().toTimeString().slice(0, 5) : value;
}
/** The overview card shows the current invoice's balance and due date; the replayed statement carries many more fields. */
const overviewStatement = (statement: {
	balanceAmount: number;
	calculatedTotalAmount: number;
	chargesAmount: number;
	creditCardId: string;
	dueDate: string | Date;
	id: string;
	paidAmount: number;
	statementDate: string | Date;
	totalAmount: number;
}) => ({
	balanceAmount: statement.balanceAmount,
	calculatedTotalAmount: statement.calculatedTotalAmount,
	chargesAmount: statement.chargesAmount,
	creditCardId: statement.creditCardId,
	dueDate: statement.dueDate,
	id: statement.id,
	paidAmount: statement.paidAmount,
	statementDate: statement.statementDate,
	totalAmount: statement.totalAmount,
});
const pickStatement = pickDeclared(CreditCardStatementReturn);
const pickStatementDetail = pickDeclared(CreditCardStatementDetailReturn);
const pickStatementPayment = pickDeclared(TransactionReturn);
const pickStatementPurchase = pickDeclared(CreditPurchaseReturn);
const RefundPolicyDTO = t.Union([t.Literal("KEEP_INSTALLMENTS"), t.Literal("CANCEL_FUTURE_INSTALLMENTS")]);
const PurchaseFields = {
	currency: t.Optional(CurrencyDTO),
	debtSplit: t.Optional(t.Nullable(DebtSplitInputDTO)),
	description: t.Optional(t.String({ maxLength: 500 })),
	feeAmount: t.Optional(t.Number({ minimum: 0 })),
	feeDescription: t.Optional(t.String({ maxLength: 100 })),
	fees: t.Optional(t.Array(FinancialFeeDTO, { maxItems: 20 })),
	installments: t.Optional(t.Integer({ maximum: 48, minimum: 1 })),
	statementDate: t.Optional(t.Nullable(t.String({ format: "date" }))),
	storeName: t.Optional(t.Nullable(t.String({ maxLength: 200 }))),
	tags: t.Optional(TagList),
	targetAmount: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0 }))),
	time: t.Optional(t.Nullable(t.String())),
};
const CreatePurchaseBody = t.Object({
	...PurchaseFields,
	isStatementCharge: t.Optional(t.Boolean()),
	matchDebtEventId: t.Optional(t.String()),
	purchaseDate: t.String({ format: "date" }),
	recurrenceId: t.Optional(t.String()),
	recurrenceOccurrenceDate: t.Optional(t.String({ format: "date" })),
	totalAmount: t.Number({ exclusiveMinimum: 0 }),
});
const UpdatePurchaseBody = t.Object({
	...PurchaseFields,
	creditCardId: t.Optional(t.String()),
	installmentAmount: t.Optional(t.Number({ exclusiveMinimum: 0 })),
	purchaseDate: t.Optional(t.String({ format: "date" })),
	totalAmount: t.Optional(t.Number({ exclusiveMinimum: 0 })),
});
export const CreditCardsController = new Elysia({ prefix: "/credit-cards" })
	.get(
		"/statement-owner/:statementId",
		async ({ params, request }) => {
			const view = await requireViewContext(request);
			const [owner] = await queryRaw<{ creditCardId: string }>(
				`SELECT statement."creditCardId" FROM "CreditCardStatement" statement
     JOIN "CreditCard" card ON card.id=statement."creditCardId"
     JOIN "FinancialAccount" account ON account.id=card."financialAccountId"
     WHERE statement.id=$1 AND ${accountScopeSql(view, "account", { actor: "$2", owners: "$3" })}`,
				[params.statementId, ...scopeValues(view)],
			);
			return { creditCardId: owner?.creditCardId ?? null };
		},
		{
			detail: { operationId: "getCreditCardsStatementOwnerByStatementId" },
			params: t.Object({ statementId: t.String({ maxLength: 200, minLength: 1 }) }),
			response: StatementOwnerReturn,
		},
	)
	.get(
		"/payment-suggestions",
		async ({ request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const cached = await distributedCache.remember(
				userId,
				"credit-cards:overview",
				viewCacheParameters(view, { date: currentDateKey(), kind: "payment-suggestions" }),
				() => getPaymentSuggestions(userId, view),
			);
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			return cached.value;
		},
		{
			detail: { operationId: "getCreditCardsPaymentSuggestions" },
			response: t.Array(PaymentSuggestionReturn),
		},
	)
	.put(
		"/:id/payer",
		async ({ params, body, request }) =>
			setCardPayer(
				await editableCardOwner(params.id, await requireUserId(request)),
				params.id,
				body.paymentAccountId,
				body.paymentSuggestionsEnabled,
			),
		{
			body: t.Object({
				paymentAccountId: t.Nullable(t.String()),
				paymentSuggestionsEnabled: t.Boolean(),
			}),
			detail: { operationId: "putCreditCardsByIdPayer" },
			response: t.Object({
				paymentAccountId: t.Nullable(t.String()),
				paymentSuggestionsEnabled: t.Boolean(),
			}),
		},
	)
	.post(
		"/:id/payment-suggestions/confirm",
		async ({ params, body, request }) =>
			confirmSuggestedPayment(
				await editableCardOwner(params.id, await requireUserId(request)),
				params.id,
				body,
			),
		{
			body: ConfirmPaymentSuggestionDTO,
			detail: { operationId: "postCreditCardsByIdPaymentSuggestionsConfirm" },
			response: ConfirmPaymentSuggestionReturn,
		},
	)

	.onTransform(({ body }) => {
		rejectLegacyFinancialFields(body);
	})
	.get(
		"/",
		async ({ request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const scope = { actor: "$1", owners: "$2" };
			const cached = await distributedCache.remember(
				userId,
				"credit-cards:overview",
				viewCacheParameters(view, { version: 2 }),
				async () => {
					const cards = await queryRaw<{
						accountName: string | null;
						access: "EDIT" | "OWNER" | "VIEW";
						calendarHistory: (typeof CreditCardOverviewReturn.static)["calendarHistory"];
						cardNetwork: string | null;
						cashbackAccountId: string | null;
						cashbackRate: number | null;
						cashbackYieldPeriod: string | null;
						cashbackYieldReferencePercentage: number | null;
						cashbackYieldReferenceRate: number | null;
						creditLimit: number;
						currency: string;
						dueDay: number;
						excludeFromTotals: boolean;
						financialAccountId: string;
						id: string;
						ignoreStatementsBefore: Date | string | null;
						lastFourDigits: string | null;
						ownerId: string;
						paymentAccountId: string | null;
						paymentSuggestionsEnabled: boolean;
						restrictedStoreId: string | null;
						restrictedStoreName: string | null;
						securityDeposit: number | null;
						statementDay: number;
						workingDueDate: boolean;
					}>(
						`SELECT COALESCE(account."name", institution."name", 'Cartão de crédito') AS "accountName",
card."calendarHistory", card."cardNetwork", card."lastFourDigits", card."cashbackAccountId", card."cashbackRate"::float8 AS "cashbackRate", card."cashbackYieldPeriod",
card."cashbackYieldReferencePercentage"::float8 AS "cashbackYieldReferencePercentage", card."cashbackYieldReferenceRate"::float8 AS "cashbackYieldReferenceRate",
card."creditLimit"::float8 AS "creditLimit", card."currency", card."dueDay", card."excludeFromTotals", card."financialAccountId", card."id",
card."ignoreStatementsBefore", card."paymentAccountId", card."paymentSuggestionsEnabled", card."securityDeposit"::float8 AS "securityDeposit", card."statementDay", card."workingDueDate",
card."restrictedStoreId", restricted_store."name" AS "restrictedStoreName",
account."userId" AS "ownerId", ${accessSql("account", "FinancialAccount", scope)} AS "access"
FROM "CreditCard" card JOIN "FinancialAccount" account ON account."id"=card."financialAccountId"
LEFT JOIN "Store" restricted_store ON restricted_store."id"=card."restrictedStoreId"
LEFT JOIN "FinancialInstitution" institution ON institution."id"=account."institutionId"
WHERE ${accountScopeSql(view, "account", scope)} AND NOT account."isHidden"
ORDER BY account."name" ASC, card."id" ASC`,
						[...scopeValues(view)],
					);
					if (cards.length === 0) return [];
					const reviewCounts = await queryRaw<{ creditCardId: string; count: number }>(
						`SELECT review."creditCardId", count(*)::int AS count FROM "CreditRefundReview" review JOIN "CreditEntryReference" ref ON ref."id"=review."id" JOIN "CreditCard" review_card ON review_card."id"=review."creditCardId" JOIN "FinancialAccount" review_account ON review_account."id"=review_card."financialAccountId" WHERE review."userId"=review_account."userId" AND ${accountScopeSql(view, "review_account", scope)} AND review."approvedAt" IS NULL AND ref."requiresRefundReview" GROUP BY review."creditCardId"`,
						[...scopeValues(view)],
					);
					const countsByCard = new Map(reviewCounts.map(row => [row.creditCardId, row.count]));
					const rows = await queryRaw<CreditOverviewRow>(creditOverviewSqlFor(view), [
						...scopeValues(view),
					]);
					const replayCards = rows
						.filter(row => row.kind === "card")
						.map(row => row.data) as unknown as CreditOverviewCard[];
					const statements = replayOverviewStatements(
						userId,
						replayCards,
						rows,
						businessNow().toISOString().slice(0, 10),
					);
					const byCard = new Map<string, typeof statements>();
					for (const statement of statements) {
						const items = byCard.get(statement.creditCardId) ?? [];
						items.push(statement);
						byCard.set(statement.creditCardId, items);
					}
					const managedRules = await cardRulesByAccount(cards.map(card => card.financialAccountId));
					return cards.map((card): typeof CreditCardOverviewReturn.static => {
						const effectiveStatements = byCard.get(card.id) ?? [];
						const currentStatement =
							currentPaymentStatement(effectiveStatements, businessNow()) ?? null;
						const resolvedCard = { ...card, ...managedRules.get(card.financialAccountId) };
						const period = resolvedCard.cashbackYieldPeriod;
						if (period !== null && period !== "MONTHLY" && period !== "YEARLY")
							throw new HttpException("Período de rendimento inválido", 500);
						return {
							...normalizeCardCalendar(resolvedCard),
							cashbackYieldPeriod: period,
							currentStatement: currentStatement && overviewStatement(currentStatement),
							limit: creditLimitOverview(
								Number(card.creditLimit),
								card.currency,
								effectiveStatements,
							),
							pendingRefundReviewCount: countsByCard.get(card.id) ?? 0,
						};
					});
				},
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return null;
			}
			return cached.value;
		},
		{
			detail: { operationId: "getCreditCards", tags: ["Credit Cards"] },
			response: { 200: t.Array(CreditCardOverviewReturn), 304: t.Null() },
		},
	)
	.get(
		"/:id",
		async ({ params, request }) => {
			const view = await requireViewContext(request);
			if (view.includeShared) await resolveCardOwner(view, params.id);
			else await assertCreditCardOwnership(params.id, view.actorId);
			const card = await queryFirst(
				db.sql.public.CreditCard.innerJoin(db.sql.public.FinancialAccount, (fields, functions) =>
					functions.eq(fields.CreditCard.financialAccountId, fields.FinancialAccount.id),
				)
					.outerLeftJoin(db.sql.public.FinancialInstitution, (fields, functions) =>
						functions.eq(fields.FinancialAccount.institutionId, fields.FinancialInstitution.id),
					)
					.select((fields, functions) => ({
						accountName:
							functions.raw`COALESCE(${fields.FinancialAccount.name}, ${fields.FinancialInstitution.name}, 'Cartão de crédito')`.returns(
								"sql/varchar@1",
							),
						calendarHistory: fields.CreditCard.calendarHistory,
						cardNetwork: fields.CreditCard.cardNetwork,
						cashbackAccountId: fields.CreditCard.cashbackAccountId,
						cashbackRate: fields.CreditCard.cashbackRate,
						cashbackYieldPeriod: fields.CreditCard.cashbackYieldPeriod,
						cashbackYieldReferencePercentage: fields.CreditCard.cashbackYieldReferencePercentage,
						cashbackYieldReferenceRate: fields.CreditCard.cashbackYieldReferenceRate,
						createdAt: fields.CreditCard.createdAt,
						creditLimit: fields.CreditCard.creditLimit,
						dueDay: fields.CreditCard.dueDay,
						excludeFromTotals: fields.CreditCard.excludeFromTotals,
						financialAccountId: fields.CreditCard.financialAccountId,
						id: fields.CreditCard.id,
						ignoreStatementsBefore: fields.CreditCard.ignoreStatementsBefore,
						lastFourDigits: fields.CreditCard.lastFourDigits,
						paymentAccountId: fields.CreditCard.paymentAccountId,
						paymentSuggestionsEnabled: fields.CreditCard.paymentSuggestionsEnabled,
						restrictedStoreId: fields.CreditCard.restrictedStoreId,
						securityDeposit: fields.CreditCard.securityDeposit,
						statementDay: fields.CreditCard.statementDay,
						workingDueDate: fields.CreditCard.workingDueDate,
					}))
					.where((fields, functions) => functions.eq(fields.CreditCard.id, params.id))
					.limit(1)
					.build(),
			);

			if (!card) {
				throw new HttpException("Credit card not found", 404);
			}

			const [ownership] = await queryRaw<{ access: "EDIT" | "OWNER" | "VIEW"; ownerId: string }>(
				`SELECT account."userId" AS "ownerId", ${accessSql("account", "FinancialAccount", { actor: "$1" })} AS "access" FROM "FinancialAccount" account WHERE account."id"=$2`,
				[view.actorId, card.financialAccountId],
			);
			return {
				...card,
				...cardRuleValues(await accountCardRules(card.financialAccountId)),
				access: ownership?.access ?? "VIEW",
				ownerId: ownership?.ownerId ?? view.actorId,
			};
		},
		{
			detail: { operationId: "getCreditCardsById", tags: ["Credit Cards"] },
			params: t.Object({
				id: t.String({ maxLength: 36, minLength: 1 }),
			}),
		},
	)
	.patch(
		"/:id/statement-cutoff",
		async ({ body, params, request }) => {
			await editableCardOwner(params.id, await requireUserId(request));
			if (body.statementDate) {
				const statement = await queryFirst(
					db.sql.public.CreditCardStatement.select("id")
						.where((fields, functions) =>
							functions.and(
								functions.eq(fields.creditCardId, params.id),
								functions.eq(fields.statementDate, body.statementDate),
							),
						)
						.limit(1)
						.build(),
				);
				if (!statement) throw new HttpException("Fatura não encontrada", 404);
			}
			const cutoff = body.statementDate ? statementCutoffAfter(body.statementDate) : null;
			await executeStatement(
				db.sql.public.CreditCard.update({
					ignoreStatementsBefore: cutoff,
					updatedAt: new Date(),
				})
					.where((fields, functions) => functions.eq(fields.id, params.id))
					.build(),
			);
			return { ignoreStatementsBefore: cutoff };
		},
		{
			body: t.Object({
				statementDate: t.Nullable(
					t.String({ pattern: "^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$" }),
				),
			}),
			detail: { operationId: "patchCreditCardsByIdStatementCutoff" },
			params: t.Object({ id: t.String({ maxLength: 36, minLength: 1 }) }),
		},
	)
	.get(
		"/:id/refund-reviews",
		async ({ params, request }) => {
			const view = await requireViewContext(request);
			const userId = await resolveCardOwner(view, params.id);
			return queryRaw<{ id: string; original: Record<string, unknown> }>(
				`SELECT r."id", archive."original" FROM "CreditEntryReference" r JOIN "CreditRefundReview" archive ON archive."id"=r."id" WHERE r."requiresRefundReview" AND archive."approvedAt" IS NULL AND archive."creditCardId"=$1 AND archive."userId"=$2 ORDER BY archive."createdAt"`,
				[params.id, userId],
			);
		},
		{ detail: { operationId: "getCreditCardsByIdRefundReviews" } },
	)
	.post(
		"/:id/refund-reviews/:reviewId/approve",
		async ({ params, body, request }) => {
			const userId = await editableCardOwner(params.id, await requireUserId(request));
			return withRawTransaction(async query => {
				const [review] = await query<{
					id: string;
					original: {
						purchaseDate: string;
						totalAmount: number;
						time: string | null;
						externalId: string | null;
					};
				}>(
					`SELECT r."id", archive."original" FROM "CreditEntryReference" r JOIN "CreditRefundReview" archive ON archive."id"=r."id" WHERE r."id"=$1 AND r."requiresRefundReview" AND archive."approvedAt" IS NULL AND archive."creditCardId"=$2 AND archive."userId"=$3 FOR UPDATE OF r`,
					[params.reviewId, params.id, userId],
				);
				if (!review) throw new HttpException("Reembolso pendente não encontrado", 404);
				if (Boolean(body.purchaseId) === Boolean(body.purchase))
					throw new HttpException("Vincule ou reconstrua a compra original", 400);
				const amount = Math.abs(Number(review.original.totalAmount));
				if (!Number.isFinite(amount) || amount <= 0)
					throw new HttpException("Valor original do reembolso inválido", 400);
				let purchaseId = "";
				await mutateCreditBook(userId, params.id, book => {
					const purchase = body.purchaseId
						? book.purchases.find(p => p.id === body.purchaseId)
						: body.purchase
							? newBookPurchase(book, {
									...body.purchase,
									storeName: body.purchase.storeName ?? null,
									tags: body.purchase.tags ?? [],
								})
							: null;
					if (!purchase) throw new HttpException("Compra original não encontrada", 404);
					purchaseId = purchase.id;
					const refund = addBookRefund(book, purchase.id, {
						amount,
						creditDate: String(review.original.purchaseDate).slice(0, 10),
						id: review.id,
						policy: body.policy,
					});
					refund.time = review.original.time ?? null;
					refund.externalId = review.original.externalId ?? null;
				});
				await query(
					'UPDATE "CreditRefundReview" SET "approvedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP WHERE "id"=$1 AND "userId"=$2',
					[review.id, userId],
				);
				return { id: review.id, purchaseId };
			});
		},
		{
			body: t.Object({
				policy: t.Optional(RefundPolicyDTO),
				purchase: t.Optional(
					t.Object({
						description: t.String({ maxLength: 500, minLength: 1 }),
						installments: t.Integer({ maximum: 48, minimum: 1 }),
						purchaseDate: t.String({ format: "date" }),
						storeName: t.Optional(t.String()),
						tags: t.Optional(TagList),
						totalAmount: t.Number({ exclusiveMinimum: 0 }),
					}),
				),
				purchaseId: t.Optional(t.String()),
			}),
			detail: { operationId: "postCreditCardsByIdRefundReviewsByReviewIdApprove" },
		},
	)
	.get(
		"/:id/purchases/:purchaseId",
		async ({ params, request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const cached = await distributedCache.remember(
				userId,
				"credit-cards:overview",
				viewCacheParameters(view, { domain: "purchase-edit", format: 6, ...params }),
				async () => {
					const rows = await queryRaw<{
						access: "EDIT" | "OWNER" | "VIEW";
						ownerId: string;
						id: string;
						totalAmount: number;
						purchaseDate: Date;
						time: string | null;
						externalId: string | null;
						feeAmount: number | null;
						currency: string;
						bookingCurrency: string;
						originalAmount: number | null;
						exchangeRate: number | null;
						fees: import("~/modules/currencies/application/financial-money").FinancialFee[];
						installmentImportedNumbers: number[];
						refinancedFromPurchaseId: string | null;
						refinancingPurchaseIds: string[];
						statementDate: string | null;
					}>(
						`
				SELECT (SELECT i."purchaseId" FROM "CreditInstallmentRecord" i WHERE i."settledByPurchaseId"=p."id" LIMIT 1) AS "refinancedFromPurchaseId",
COALESCE((SELECT jsonb_agg(DISTINCT i."settledByPurchaseId") FROM "CreditInstallmentRecord" i WHERE i."purchaseId"=p."id" AND i."settledByPurchaseId" IS NOT NULL), '[]'::jsonb) AS "refinancingPurchaseIds",
p."userId" AS "ownerId", ${accessSql("p", "CreditPurchaseRecord", { actor: "$3" })} AS "access",
p."id", p."bookingCurrency", p."totalAmount", p."purchaseDate", p."time", p."externalId", p."feeAmount", p."currency", p."originalAmount", p."exchangeRate", p."fees",
				COALESCE((SELECT jsonb_agg(plan."number" ORDER BY plan."number") FROM "CreditInstallmentPlan" plan WHERE plan."purchaseId"=p."id" AND plan."hasImportedAmount"), '[]'::jsonb) AS "installmentImportedNumbers",
				COALESCE((SELECT to_char(st."statementDate",'YYYY-MM-DD') FROM "CreditInstallmentRecord" i JOIN "CreditCardStatement" st ON st."id"=i."statementId" WHERE i."purchaseId"=p."id" AND i."number"=1), (SELECT to_char(plan."statementDate",'YYYY-MM-DD') FROM "CreditInstallmentPlan" plan WHERE plan."purchaseId"=p."id" AND plan."number"=1)) AS "statementDate"
				FROM "CreditPurchaseRecord" p WHERE p."id"=$1 AND p."creditCardId"=$2 AND ${movementScopeSql(view, "p", { actor: "$3", owners: "$4" }, "CREDIT_PURCHASE")}`,
						[params.purchaseId, params.id, ...scopeValues(view)],
					);
					const row = rows[0];
					if (!row) throw new HttpException("Compra não encontrada", 404);
					return {
						access: row.access,
						currency: row.currency,
						debtSplit: await getDebtSplitReturn(
							{ creditPurchaseId: row.id },
							Number(row.totalAmount),
							row.ownerId,
						),
						exchangeRate: row.exchangeRate == null ? null : Number(row.exchangeRate),
						externalId: row.externalId,
						feeAmount: row.feeAmount,
						fees: row.fees,
						id: row.id,
						installmentImportedNumbers: row.installmentImportedNumbers,
						originalAmount: row.originalAmount == null ? null : Number(row.originalAmount),
						ownerId: row.ownerId,
						purchaseDate: row.purchaseDate.toISOString().slice(0, 10),
						refinancedFromPurchaseId: row.refinancedFromPurchaseId,
						refinancingPurchaseIds: row.refinancingPurchaseIds,
						statementDate: row.statementDate,
						time: row.time,
						totalAmountCents: moneyCents(Number(row.totalAmount), 1, row.bookingCurrency),
					};
				},
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return null;
			}
			return cached.value;
		},
		{
			detail: { operationId: "getCreditCardsByIdPurchasesByPurchaseId" },
			response: t.Union([CreditPurchaseEditReturn, t.Null()]),
		},
	)
	.get(
		"/:id/book",
		async ({ params, request }) => {
			const view = await requireViewContext(request);
			const book = await readCreditBook(view.actorId, params.id, true, view);
			const response: CreditBookViewDTO = {
				card: book.card,
				installments: book.installments.map(item => ({
					amountCents: item.amountCents,
					id: item.id,
					// Unsettled is the default the plan assumes, so only settled installments say so.
					...(item.isSettled ? { isSettled: true as const } : {}),
					number: item.number,
					purchaseId: item.purchaseId,
					...(item.settledByPurchaseId ? { settledByPurchaseId: item.settledByPurchaseId } : {}),
					statementId: item.statementId,
				})),
				purchases: book.purchases.map(purchase => ({
					bookingCurrency: purchase.bookingCurrency,
					creditCardId: purchase.creditCardId,
					debtSplitRule: purchase.debtSplitRule,
					description: purchase.description,
					id: purchase.id,
					installmentAmountsCents: [...purchase.installmentAmountsCents],
					installmentStatementDates: purchase.installmentStatementDates,
					purchaseDate: purchase.purchaseDate,
					totalAmountCents: purchase.totalAmountCents,
				})),
				refunds: book.refunds.map(refund => ({
					amountCents: refund.amountCents,
					canceledInstallmentNumbers: refund.canceledInstallmentNumbers,
					cancellationEligible: refund.cancellationEligible,
					creditDate: refund.creditDate,
					creditStatementId: refund.creditStatementId,
					debtSplitRule: refund.debtSplitRule,
					deletedAt: refund.deletedAt,
					id: refund.id,
					policy: refund.policy,
					purchaseId: refund.purchaseId,
				})),
				statements: book.statements,
			};
			return response;
		},
		{ detail: { operationId: "getCreditCardsByIdBook" }, response: CreditBookViewDTO },
	)
	.get(
		"/:id/statements",
		async ({ params, request, query, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const cached = await distributedCache.remember(
				userId,
				`credit-cards:${params.id}:statements`,
				viewCacheParameters(view, { kind: "page", ...query }),
				async () => {
					const page = await readStatementPage(userId, params.id, query, view);
					return { ...page, items: page.items.map(pickStatement) };
				},
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return null;
			}
			return cached.value;
		},
		{
			detail: { operationId: "getCreditCardsByIdStatements" },
			query: t.Object({
				cursor: t.Optional(t.String()),
				isPaid: t.Optional(t.Boolean()),
				limit: t.Optional(t.Number({ maximum: 100, minimum: 1 })),
			}),
			response: { 200: CreditStatementPageReturn, 304: t.Null() },
		},
	)
	.patch(
		"/:id/statements/:statementId/amount",
		async ({ params, body, request }) => {
			const userId = await editableCardOwner(params.id, await requireUserId(request));
			await mutateCreditBook(userId, params.id, book =>
				setBookStatementAmount(book, params.statementId, body.amount, body.dates),
			);
			return { success: true };
		},
		{
			body: t.Object({
				amount: t.Nullable(t.Number()),
				dates: t.Optional(
					t.Object({
						dueDate: t.String({ format: "date" }),
						statementDate: t.String({ format: "date" }),
					}),
				),
			}),
			detail: { operationId: "patchCreditCardsByIdStatementsByStatementIdAmount" },
			response: t.Object({ success: t.Boolean() }),
		},
	)

	.patch(
		"/:id/statements/:statementId",
		async ({ params, body, request }) => {
			const userId = await editableCardOwner(params.id, await requireUserId(request));
			await mutateCreditBook(userId, params.id, book => {
				if (!book.statements.some(statement => statement.id === params.statementId))
					throw new HttpException("Fatura não encontrada", 404);
				updateBookStatementDates(book, params.statementId, body);
			});
			return { success: true };
		},
		{
			body: t.Object({ dueDate: t.String(), statementDate: t.String() }),
			detail: { operationId: "patchCreditCardsByIdStatementsByStatementId" },
			response: t.Object({ success: t.Boolean() }),
		},
	)

	.get(
		"/:id/statements/:statementId",
		async ({ params, request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const cached = await distributedCache.remember(
				userId,
				`credit-cards:${params.id}:statements`,
				viewCacheParameters(view, { kind: "detail", statementId: params.statementId }),
				async () => {
					const detail = await readStatementDetail(userId, params.id, params.statementId, view);
					return {
						...pickStatementDetail(detail),
						payments: detail.payments.map(pickStatementPayment),
						// Shared entries keep the owner and the viewer's access the transport contract leaves out.
						purchases: detail.purchases.map(purchase => ({
							...pickStatementPurchase(purchase),
						})),
					};
				},
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return null;
			}
			return cached.value;
		},
		{ detail: { operationId: "getCreditCardsByIdStatementsByStatementId" } },
	)
	.post(
		"/:id/purchases",
		async ({ params, body, request }) => {
			const actorId = await requireUserId(request);
			const userId = await editableCardOwner(params.id, actorId);
			if (body.recurrenceId)
				await resolveCreateOwner(actorId, {
					creditCardId: params.id,
					recurrenceId: body.recurrenceId,
				});
			if (userId !== actorId && body.matchDebtEventId)
				throw new HttpException("Conciliações de dívida só podem ser feitas pelo dono", 403);
			const targetCurrency = await creditCardCurrency(params.id);
			const money = await resolveFinancialMoney({
				amount: body.totalAmount - (body.fees === undefined ? (body.feeAmount ?? 0) : 0),
				currency: body.currency,
				date: body.purchaseDate,
				feeCurrency: targetCurrency,
				fees:
					body.fees ??
					(body.feeAmount
						? [{ amount: body.feeAmount, name: body.feeDescription ?? "Taxa", type: "FIXED" }]
						: []),
				targetAmount: body.targetAmount ?? undefined,
				targetCurrency,
			});
			const createdId = await withRawTransaction(async () => {
				if (body.matchDebtEventId && body.debtSplit)
					throw new HttpException("Rateio e conciliação não podem ser usados juntos", 400);
				const id = await mutateCreditBook(userId, params.id, async (book, query) => {
					if (statementEntryKind(body.description ?? "") === "BALANCE")
						throw new HttpException("Saldo anterior é calculado automaticamente", 400);
					if (body.isStatementCharge) {
						if (body.debtSplit || (body.installments ?? 1) !== 1)
							throw new HttpException("Encargos não permitem rateio ou parcelamento", 400);
						const s = ensureBookStatement(book, body.purchaseDate);
						book.charges.push({
							amountCents: moneyCents(money.amount, 1, book.card.currency),
							chargeDate: body.purchaseDate,
							description: body.description ?? "Encargo",
							externalId: null,
							id: crypto.randomUUID(),
							isSettled: false,
							settledByPurchaseId: null,
							statementId: s.id,
							time: resolvePurchaseTime(body.time),
						});
						return book.charges.at(-1)!.id;
					}
					const existing = body.recurrenceId
						? book.purchases.find(
								p =>
									p.recurrenceId === body.recurrenceId &&
									p.recurrenceOccurrenceDate === body.recurrenceOccurrenceDate,
							)
						: null;
					if (existing) return existing.id;

					const { statementDate, ...purchaseBody } = body;
					const created = newBookPurchase(book, {
						...purchaseBody,
						currency: money.currency,
						debtSplitRule:
							(await convertFixedSplitAtDate(
								body.debtSplit,
								body.purchaseDate,
								money.currency,
								money.bookingCurrency,
								ensureCurrencyRates,
							)) ?? null,
						description: body.description ?? "",
						exchangeRate: money.exchangeRate,
						feeAmount: money.feeAmount || null,
						fees: money.fees,
						installments: body.installments ?? 1,
						originalAmount: money.originalAmount,
						storeName: await resolveRestrictedStoreName(book.card.id, body.storeName),
						tags: body.tags ?? [],
						time: resolvePurchaseTime(body.time),
						totalAmount: money.amount,
						...(await rewardSnapshot(
							{ id: params.id },
							money.amount,
							book.card.currency ?? "BRL",
							body.purchaseDate,
							userId,
						)),
					});
					if (statementDate) setBookPurchaseStatement(book, created.id, statementDate);
					return created.id;
				});
				if (body.matchDebtEventId)
					await linkPurchaseToDebt({
						creditPurchaseId: id,
						date: body.purchaseDate,
						description: body.description,
						matchEventId: body.matchDebtEventId,
						totalAmount: money.amount,
						userId,
					});
				return id;
			});
			return (
				await presentCreditBook(await readCreditBook(userId, params.id, false), undefined, createdId)
			).filter(row => row.purchaseId === createdId || row.id === createdId);
		},
		{ body: CreatePurchaseBody, detail: { operationId: "postCreditCardsByIdPurchases" } },
	)
	.post(
		"/:id/purchases/:purchaseId/refunds",
		async ({ params, body, request }) => {
			const userId = await editableCardOwner(params.id, await requireUserId(request));
			const refund = await createNormalizedRefund(
				{ cardId: params.id, purchaseId: params.purchaseId, userId },
				{
					amount: body.amount,
					anticipate: body.anticipate,
					canceledInstallmentNumbers: body.canceledInstallmentNumbers,
					creditDate: body.purchaseDate,
					debtSplitRule: body.debtSplitRule,
					policy: body.policy,
				},
			);
			return (
				await presentCreditBook(await readCreditBook(userId, params.id, false), undefined, refund.id)
			).find(row => row.id === refund.id);
		},
		{
			body: t.Object({
				amount: t.Optional(t.Number({ exclusiveMinimum: 0 })),
				anticipate: t.Optional(t.Boolean()),
				canceledInstallmentNumbers: t.Optional(
					t.Array(t.Integer({ maximum: 48, minimum: 1 }), { maxItems: 48, uniqueItems: true }),
				),
				debtSplitRule: t.Optional(t.Nullable(DebtSplitInputDTO)),
				policy: t.Optional(RefundPolicyDTO),
				purchaseDate: t.Optional(t.String({ format: "date" })),
			}),
			detail: { operationId: "postCreditCardsByIdPurchasesByPurchaseIdRefunds" },
		},
	)
	.patch(
		"/:id/purchases/:purchaseId/refunds/:refundId",
		async ({ params, body, request }) => {
			const userId = await editableCardOwner(params.id, await requireUserId(request));
			await editNormalizedRefund(
				{ cardId: params.id, purchaseId: params.purchaseId, userId },
				params.refundId,
				{
					amount: body.amount,
					canceledInstallmentNumbers: body.canceledInstallmentNumbers,
					creditDate: body.purchaseDate,
					debtSplitRule: body.debtSplitRule,
				},
			);
			return (
				await presentCreditBook(
					await readCreditBook(userId, params.id, false),
					undefined,
					params.refundId,
				)
			).find(row => row.id === params.refundId);
		},
		{
			body: t.Object({
				amount: t.Optional(t.Number({ exclusiveMinimum: 0 })),
				canceledInstallmentNumbers: t.Optional(
					t.Array(t.Integer({ maximum: 48, minimum: 1 }), { maxItems: 48, uniqueItems: true }),
				),
				debtSplitRule: t.Optional(t.Nullable(DebtSplitInputDTO)),
				purchaseDate: t.Optional(t.String({ format: "date" })),
			}),
			detail: { operationId: "patchCreditCardsByIdPurchasesByPurchaseIdRefundsByRefundId" },
		},
	)
	.delete(
		"/:id/purchases/:purchaseId/refunds/:refundId",
		async ({ params, request }) => {
			await deleteNormalizedRefund(
				{
					cardId: params.id,
					purchaseId: params.purchaseId,
					userId: await editableCardOwner(params.id, await requireUserId(request)),
				},
				params.refundId,
			);
			return { success: true };
		},
		{ detail: { operationId: "deleteCreditCardsByIdPurchasesByPurchaseIdRefundsByRefundId" } },
	)
	.patch(
		"/:id/purchases/:purchaseId",
		async ({ params, body, request }) => {
			const actorId = await requireUserId(request);
			const userId = await editableCardOwner(params.id, actorId);
			const destinationCardId = body.creditCardId ?? params.id;
			if (destinationCardId !== params.id) {
				const destinationOwner = await editableCardOwner(destinationCardId, actorId);
				if (destinationOwner !== userId)
					throw new HttpException(
						"Não é possível mover compras entre cartões de pessoas diferentes",
						400,
					);
			}
			const targetCurrency = await creditCardCurrency(destinationCardId);
			const update = async (book: CreditBook) => {
				const p = resolveBookPurchase(book, params.purchaseId);
				const previousTotal = p.totalAmountCents;
				assertImportedPurchaseEdit(
					p.installmentAmountsCents.length,
					[
						...new Set([
							...(p.installmentImportedNumbers ?? []),
							...book.installments
								.filter(row => row.purchaseId === p.id && row.hasImportedAmount)
								.map(row => row.number),
						]),
					],
					{
						installmentNumber:
							body.installmentAmount !== undefined
								? resolveBookInstallment(book, params.purchaseId)?.number
								: undefined,
						installments: body.installments,
					},
				);
				const moneyChanged =
					body.totalAmount !== undefined ||
					body.targetAmount !== undefined ||
					body.currency !== undefined ||
					body.fees !== undefined ||
					body.feeAmount !== undefined ||
					body.purchaseDate !== undefined ||
					destinationCardId !== params.id;
				const money = moneyChanged
					? await resolveFinancialMoney({
							amount:
								body.totalAmount !== undefined
									? body.totalAmount - (body.fees === undefined ? (body.feeAmount ?? 0) : 0)
									: (p.originalAmount ??
										p.totalAmountCents / currencyScale(book.card.currency) -
											(p.feeAmount ?? 0)),
							currency: body.currency ?? p.currency,
							date: body.purchaseDate ?? p.purchaseDate,
							feeCurrency: targetCurrency,
							fees:
								body.fees ??
								(body.feeAmount !== undefined
									? body.feeAmount
										? [
												{
													amount: body.feeAmount,
													name: body.feeDescription ?? "Taxa",
													type: "FIXED",
												},
											]
										: []
									: (p.fees ?? [])),
							targetAmount: body.targetAmount ?? undefined,
							targetCurrency,
						})
					: undefined;
				if (money) {
					p.currency = money.currency;
					p.originalAmount = money.originalAmount;
					p.exchangeRate = money.exchangeRate;
					p.fees = money.fees;
					p.feeAmount = money.feeAmount || null;
				}
				if (body.installmentAmount !== undefined) {
					const i = resolveBookInstallment(book, params.purchaseId);
					if (!i) throw new HttpException("Parcela não encontrada", 404);
					const amounts = [...p.installmentAmountsCents];
					amounts[i.number - 1] = moneyCents(body.installmentAmount, 1, book.card.currency);
					p.installmentAmountsCents = amounts;
					p.totalAmountCents = amounts.reduce((a, b) => a + b, 0);
					if ("amountCents" in i) i.amountCents = amounts[i.number - 1]!;
				} else {
					const count = body.installments ?? p.installmentAmountsCents.length;
					if (money || body.installments !== undefined) {
						const total = moneyCents(
							money?.amount ?? p.totalAmountCents / currencyScale(book.card.currency),
							1,
							book.card.currency,
						);
						const known = new Map([
							...(p.installmentImportedNumbers ?? []).map(
								number => [number, p.installmentAmountsCents[number - 1]!] as const,
							),
							...book.installments
								.filter(
									i => i.purchaseId === p.id && i.number <= count && i.hasImportedAmount,
								)
								.map(i => [i.number, i.amountCents] as const),
						]);
						p.installmentAmountsCents = distributePurchaseCents(
							total,
							count,
							known,
							book.card.installmentRemainderOnFirst,
						);
						p.totalAmountCents = total;
						book.installments = book.installments.filter(
							i => i.purchaseId !== p.id || i.number <= count,
						);
						p.installmentStatementDates = p.installmentStatementDates?.slice(0, count);
						p.installmentImportedNumbers = p.installmentImportedNumbers?.filter(
							number => number <= count,
						);
						for (const i of book.installments.filter(i => i.purchaseId === p.id))
							i.amountCents = p.installmentAmountsCents[i.number - 1]!;
					}
				}
				if (body.description !== undefined) p.description = body.description;
				if (body.storeName !== undefined)
					p.storeName = await resolveRestrictedStoreName(book.card.id, body.storeName);
				if (body.time !== undefined) p.time = body.time;
				if (body.tags !== undefined) p.tags = body.tags;
				if (body.debtSplit !== undefined)
					p.debtSplitRule = await convertFixedSplitAtDate(
						body.debtSplit,
						body.purchaseDate ?? p.purchaseDate,
						p.currency ?? targetCurrency,
						targetCurrency,
						ensureCurrencyRates,
					);
				if (body.purchaseDate !== undefined) updateBookPurchaseDate(book, p.id, body.purchaseDate);
				if (body.statementDate !== undefined)
					try {
						setBookPurchaseStatement(book, p.id, body.statementDate);
					} catch (error) {
						if (error instanceof RangeError) throw new HttpException(error.message, 400);
						throw error;
					}
				if (body.feeAmount !== undefined) {
					p.feeAmount = body.feeAmount || null;
					p.feeDescription = body.feeAmount ? (body.feeDescription ?? p.feeDescription) : null;
				}
				resizePurchaseCashback(p, previousTotal);
				p.updatedAt = new Date().toISOString();
			};
			if (destinationCardId === params.id) await mutateCreditBook(userId, params.id, update);
			else
				await transferCreditBookPurchase(
					userId,
					params.id,
					destinationCardId,
					params.purchaseId,
					async (book, query) => {
						await update(book);

						const purchase = resolveBookPurchase(book, params.purchaseId);
						Object.assign(
							purchase,
							{
								cashbackAccountId: null,
								cashbackAmount: null,
								cashbackYieldPeriod: null,
								cashbackYieldReferencePercentage: null,
								cashbackYieldReferenceRate: null,
							},
							await rewardSnapshot(
								{ id: destinationCardId },
								purchase.totalAmountCents / currencyScale(book.card.currency),
								book.card.currency ?? "BRL",
								purchase.purchaseDate,
								userId,
							),
						);
					},
				);
			return (
				await presentCreditBook(
					await readCreditBook(userId, destinationCardId, false),
					undefined,
					params.purchaseId,
				)
			).find(row => row.id === params.purchaseId || row.purchaseId === params.purchaseId);
		},
		{ body: UpdatePurchaseBody, detail: { operationId: "patchCreditCardsByIdPurchasesByPurchaseId" } },
	)
	.delete(
		"/:id/purchases/:purchaseId",
		async ({ params, request }) => {
			const userId = await editableCardOwner(params.id, await requireUserId(request));
			await mutateCreditBook(userId, params.id, book => {
				const refund = book.refunds.find(r => r.id === params.purchaseId);
				if (refund) {
					removeBookRefund(book, refund.purchaseId, refund.id);
					return;
				}
				const charge = book.charges.find(ch => ch.id === params.purchaseId);
				if (charge) {
					book.charges = book.charges.filter(ch => ch.id !== charge.id);
					return;
				}
				removeBookPurchase(book, params.purchaseId);
			});
			return { success: true };
		},
		{ detail: { operationId: "deleteCreditCardsByIdPurchasesByPurchaseId" } },
	)
	.post(
		"/:id/purchases/:purchaseId/associate-fee",
		async ({ params, body, request }) => {
			const userId = await editableCardOwner(params.id, await requireUserId(request));
			await associatePurchaseAsFee(userId, params.id, params.purchaseId, body.targetPurchaseId, {
				name: body.name,
			});
			return { success: true };
		},
		{
			body: t.Object({
				name: t.Optional(t.String({ maxLength: 100, minLength: 1 })),
				targetPurchaseId: t.String(),
			}),
			detail: { operationId: "postCreditCardsByIdPurchasesByPurchaseIdAssociateFee" },
			response: t.Object({ success: t.Boolean() }),
		},
	)
	.post(
		"/:id/purchases/:purchaseId/refinance",
		async ({ params, body, request }) => {
			const userId = await editableCardOwner(params.id, await requireUserId(request));
			let settledAmount = 0;
			let totalAmount = 0;
			let affectedIds: string[] = [];
			await mutateCreditBook(userId, params.id, book => {
				const sourceId = resolveBookPurchase(book, params.purchaseId).id;
				const previousIds = new Set(book.purchases.map(p => p.id));
				const result = refinanceBookPurchase(book, sourceId, body);
				affectedIds = [
					sourceId,
					...book.purchases.filter(p => !previousIds.has(p.id)).map(p => p.id),
				];
				settledAmount = result.settledAmount;
				totalAmount = result.totalAmount;
			});
			return {
				purchases: await presentCreditBook(
					await readCreditBook(userId, params.id, false),
					undefined,
					affectedIds,
				),
				settledAmount,
				totalAmount,
			};
		},
		{
			body: t.Object({
				feeAmount: t.Optional(t.Number({ minimum: 0 })),
				installments: t.Integer({ maximum: 48, minimum: 1 }),
				purchaseDate: t.String({ format: "date" }),
				sourceTime: t.Optional(
					t.Nullable(t.String({ pattern: "^(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?$" })),
				),
				time: t.Optional(
					t.Nullable(t.String({ pattern: "^(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?$" })),
				),
				totalAmount: t.Optional(t.Number({ exclusiveMinimum: 0 })),
			}),
			detail: { operationId: "postCreditCardsByIdPurchasesByPurchaseIdRefinance" },
		},
	)
	.post(
		"/:id/purchases/:purchaseId/anticipate",
		async ({ params, body, request }) => {
			const userId = await editableCardOwner(params.id, await requireUserId(request));
			await mutateCreditBook(userId, params.id, book => {
				anticipateBookInstallments(book, resolveBookPurchase(book, params.purchaseId).id, body);
			});
			return { success: true };
		},
		{
			body: t.Object({
				anticipationDate: t.String({ format: "date" }),
				discount: t.Optional(t.Number({ exclusiveMinimum: 0 })),
				installmentNumbers: t.Array(t.Integer({ maximum: 48, minimum: 1 }), {
					maxItems: 48,
					minItems: 1,
				}),
			}),
			detail: { operationId: "postCreditCardsByIdPurchasesByPurchaseIdAnticipate" },
			response: t.Object({ success: t.Boolean() }),
		},
	)
	.post(
		"/:id/payments",
		async ({ params, body, request }) => {
			const actorId = await requireUserId(request);
			const userId = await editableCardOwner(params.id, actorId);
			await assertBalanceAccountOwnership(body.financialAccountId, actorId);
			if ((await resolveCreateOwner(actorId, { accountIds: [body.financialAccountId] })) !== userId)
				throw new HttpException("A conta de pagamento deve pertencer ao dono do cartão", 400);
			const source = await resolveAccountAsset(body.financialAccountId, body.currency, {
				create: true,
				fiatOnly: true,
				userId,
			});
			const paymentCurrency = await creditCardCurrency(params.id);
			const money = await resolveFinancialMoney({
				amount: body.amount,
				currency: source.assetCode,
				date: body.date,
				targetCurrency: paymentCurrency,
			});
			const transaction = await withTransaction(async executor => {
				await queryRaw(`SELECT "id" FROM "CreditCard" WHERE "id"=$1 FOR UPDATE`, [params.id]);
				await queryRaw(`SELECT "id" FROM "FinancialAccount" WHERE "id"=$1 FOR UPDATE`, [
					body.financialAccountId,
				]);
				const payment = await executor.queryFirst(
					executor.db.sql.public.Transaction.insert([
						{
							amount: String(body.amount),
							bookingCurrency: source.assetCode,
							currency: source.assetCode,
							date: body.date,
							originFinancialAccountId: body.financialAccountId,
							paymentAmount: String(money.amount),
							paymentCreditCardId: params.id,
							paymentCurrency,
							time: resolvePurchaseTime(body.time),
							type: "EXPENSE",
							userId,
						},
					])
						.returning(
							"id",
							"amount",
							"paymentCreditCardId",
							"date",
							"description",
							"type",
							"originFinancialAccountId",
							"time",
							"createdAt",
						)
						.build(),
				);
				if (!payment) throw new HttpException("Pagamento não criado", 500);
				await recalculateStatementPayments(executor, [params.id]);
				return payment;
			});
			await enqueueAccountYieldRecalculation(
				body.financialAccountId,
				new Date(body.date),
				`transaction:${transaction.id}`,
			);
			return { transaction };
		},
		{
			body: t.Object({
				amount: t.Number({ exclusiveMinimum: 0 }),
				currency: t.Optional(CurrencyDTO),
				date: t.String({ format: "date" }),
				financialAccountId: t.String({ maxLength: 36, minLength: 1 }),
				time: t.Optional(
					t.Nullable(t.String({ pattern: "^(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?$" })),
				),
			}),
			detail: { operationId: "postCreditCardsByIdPayments", tags: ["Credit Cards"] },
			params: t.Object({ id: t.String({ maxLength: 36, minLength: 1 }) }),
		},
	)
	.get(
		"/:id/history",
		async ({ params, request }) => {
			const view = await requireViewContext(request);
			if (view.includeShared) await resolveCardOwner(view, params.id);
			else await assertCreditCardOwnership(params.id, view.actorId);
			const history = await queryRows(
				db.sql.public.CreditCardHistory.select(
					"id",
					"creditCardId",
					"field",
					"oldValue",
					"newValue",
					"changedAt",
				)
					.where((fields, functions) => functions.eq(fields.creditCardId, params.id))
					.orderBy("changedAt", { direction: "desc" })
					.build(),
			);

			return history;
		},
		{
			detail: { operationId: "getCreditCardsByIdHistory", tags: ["Credit Cards"] },
			params: t.Object({
				id: t.String({ maxLength: 36, minLength: 1 }),
			}),
		},
	);
