import { loanAccountAmounts, loanInstallments } from "@zaimu/finance/loan";
import {
	type LoanContractBook,
	loanContractSummary,
	loanScheduleTotal,
	outstandingLoanSchedule,
} from "@zaimu/finance/loan-contract";
import { roundMoney } from "@zaimu/finance/money";
import { businessNow } from "@zaimu/finance/time-zone";
import { differenceInMonths } from "date-fns";
import Elysia, { t } from "elysia";
import { resolveAccountAsset } from "~/modules/accounts/application/account-assets";
import { visibleInstitution } from "~/modules/accounts/application/universal-institutions";
import { assertBalanceAccountOwnership, assertDirectOwnership, requireUserId } from "~/modules/auth";
import { requireEditableOwner, resolveCreateOwner } from "~/modules/auth/ownership";
import { requireViewContext } from "~/modules/auth/view-context";
import { assertSupportedCurrency, defaultCurrency } from "~/modules/currencies/application/currency-defaults";
import { getCurrencyRate } from "~/modules/currencies/infra/currency-exchange";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import {
	accessSql,
	loanScopeSql,
	scopeValues,
	viewCacheParameters,
} from "~/modules/sharing/application/shared-scope";
import { replaceEntityTags, tagEntityType } from "~/modules/tags/application/tag-assignments";
import { userFinancialDate } from "~/shared/application/financial-date";
import {
	decodePaginationCursor,
	encodePaginationCursor,
	paginationFilterHash,
} from "~/shared/application/pagination-cursor";
import { HttpException } from "~/shared/errors";
import { distributedCache } from "~/shared/infra/cache";
import {
	db,
	executeStatement,
	nullableNumeric,
	queryFirst,
	queryRaw,
	queryRows,
	withRawTransaction,
} from "~/shared/infra/sql";
import { loanPaymentTotals, visibleLoanOwner } from "../../application/loan-contracts";
import { assertLoanPurchaseInput, loanRewardSnapshot } from "../../application/loan-purchase";
import { decodePaymentCursor, paymentFilterHash, paymentPage } from "./loan-payment-pagination";
import { LoanContractsController } from "./LoanContractsController";
import { LoanPaymentPageReturn, LoanPaymentReturn } from "./LoansDTO";

const loanColumns = [
	"institutionId",
	"contractBook",
	"currency",
	"id",
	"userId",
	"lender",
	"principalAmount",
	"interestRate",
	"totalInstallments",
	"installmentAmount",
	"dueDay",
	"startDate",
	"firstDueDate",
	"description",
	"amortization",
	"storeName",
	"time",
	"cashbackAccountId",
	"cashbackAmount",
	"cashbackCurrency",
	"cashbackSourceAmount",
] as const;
const loanPaymentColumns = [
	"accountAmount",
	"accountCurrency",
	"currency",
	"id",
	"loanId",
	"financialAccountId",
	"installmentNumber",
	"principalPaid",
	"interestPaid",
	"totalPaid",
	"dueDate",
	"paidDate",
	"isAdvanced",
	"advanceType",
	"transactionId",
] as const;

const AmortizationType = t.Union([t.Literal("PRICE"), t.Literal("SAC")]);
const AdvanceType = t.Union([t.Literal("FRONT"), t.Literal("BACK")]);
interface LoanHistoryCursor {
	changedAt: string;
	id: string;
}

interface LoanDetailRow extends Record<string, unknown> {
	installmentAmount: number | string;
	interestRate: number | string;
	principalAmount: number | string;
}

interface LoanListRow extends Record<string, unknown> {
	cashbackAmount: null | string;
	cashbackCurrency: null | string;
	contractBook: LoanContractBook | null;
	amortization: "PRICE" | "SAC";
	description: null | string;
	dueDay: number;
	firstDueDate: Date;
	id: string;
	installmentAmount: string;
	interestRate: string;
	lender: string;
	paidInstallments: string;
	principalAmount: string;
	remainingInstallments: string;
	remainingPrincipal: string;
	startDate: Date;
	storeName: null | string;
	tags: string[];
	time: null | string;
	totalInstallments: number;
	totalPaid: string;
	userId: string;
}

const isLoanHistoryCursor = (value: unknown): value is LoanHistoryCursor => {
	if (!value || typeof value !== "object") return false;
	const candidate = value as Record<string, unknown>;
	return typeof candidate.changedAt === "string" && typeof candidate.id === "string";
};

/**
 * Calculate loan amortization schedule
 */
function calculateLoanSchedule(
	principal: number,
	monthlyRate: number,
	totalInstallments: number,
	amortization: "PRICE" | "SAC",
	startDate: Date,
	firstDueDate: Date,
	currency: string,
) {
	let remainingBalance = principal;
	return loanInstallments({
		amortization,
		currency,
		firstDueDate: firstDueDate.toISOString().slice(0, 10),
		interestRate: monthlyRate,
		principalAmount: principal,
		totalInstallments,
	}).map(row => {
		remainingBalance = Math.max(0, remainingBalance - row.principalPaid);
		return {
			dueDate: new Date(`${row.dueDate}T12:00:00`),
			installmentNumber: row.installmentNumber,
			interest: row.interestPaid,
			principal: row.principalPaid,
			remainingBalance,
			total: row.totalPaid,
		};
	});
}

/**
 * Calculate early payoff amount at a given date
 * Considers front advance (pay from start) or back advance (pay from end)
 */
function calculateEarlyPayoff(
	loan: {
		principalAmount: number;
		interestRate: number;
		totalInstallments: number;
		amortization: "PRICE" | "SAC";
		startDate: Date;
		firstDueDate: Date;
	},
	paidInstallments: number,
	targetDate: Date,
	advanceType: "FRONT" | "BACK",
	unpaidPrincipal: number,
	unpaidInterest: number,
): {
	totalToPay: number;
	savedInterest: number;
	remainingPrincipal: number;
} {
	const monthlyRate = Number(loan.interestRate);
	const remainingPrincipal = unpaidPrincipal;

	if (advanceType === "BACK") {
		// Back advance: Pay remaining principal without future interest

		return {
			remainingPrincipal,
			savedInterest: unpaidInterest,
			totalToPay: remainingPrincipal,
		};
	}
	// Front advance: Pay principal + accrued interest until target date
	const monthsToTarget = differenceInMonths(targetDate, new Date(loan.firstDueDate)) + 1;
	const accruedInterest = remainingPrincipal * monthlyRate * Math.max(0, monthsToTarget - paidInstallments);

	return {
		remainingPrincipal,
		savedInterest: Math.max(0, unpaidInterest - accruedInterest),
		totalToPay: remainingPrincipal + accruedInterest,
	};
}

const LegacyLoansController = new Elysia({ detail: { tags: ["Loans"] }, prefix: "/loans" })
	.get(
		"/",
		async ({ request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const scope = { actor: "$1", owners: "$2" };
			const cached = await distributedCache.remember(
				userId,
				"loans:list",
				viewCacheParameters(view, { version: 4 }),
				async () => {
					const loans = await queryRaw<LoanListRow>(
						`SELECT loan."institutionId", loan."recurrenceId", loan."debtPersonId", loan."contractBook", loan."currency", loan."id", loan."userId", loan."lender", loan."principalAmount", loan."interestRate", loan."totalInstallments", loan."installmentAmount", loan."dueDay", loan."startDate", loan."firstDueDate", loan."description", loan."amortization", loan."storeName", loan."time"::text AS "time", loan."cashbackAmount", loan."cashbackCurrency", loan."userId" AS "ownerId", ${accessSql("loan", "Loan", scope)} AS "access", COALESCE((SELECT array_agg(assignment."tag" ORDER BY assignment."tag" COLLATE "C") FROM "TagAssignment" assignment WHERE assignment."entityType"='LOAN' AND assignment."entityId"=loan."id"), '{}') AS "tags", COUNT(payment."id") FILTER (WHERE payment."paidDate" IS NOT NULL) AS "paidInstallments",
					        loan."totalInstallments" - COUNT(payment."id") FILTER (WHERE payment."paidDate" IS NOT NULL) AS "remainingInstallments",
					        COALESCE(SUM(payment."totalPaid") FILTER (WHERE payment."paidDate" IS NOT NULL), 0) AS "totalPaid",
					        COALESCE(SUM(payment."principalPaid") FILTER (WHERE payment."paidDate" IS NULL), 0) AS "remainingPrincipal",
 COALESCE(SUM(payment."totalPaid") FILTER (WHERE payment."paidDate" IS NULL), 0) AS "remainingTotal"
					 FROM "public"."Loan" loan
					 LEFT JOIN "public"."LoanPayment" payment ON payment."loanId" = loan."id"
					 WHERE ${loanScopeSql(view, "loan", scope)}
					 GROUP BY loan."id"
					 ORDER BY loan."startDate" DESC, loan."id" DESC`,
						[...scopeValues(view)],
					);
					return loans.map(loan => {
						const outstanding = loan.contractBook
							? outstandingLoanSchedule(loan.contractBook)
							: undefined;
						return {
							...loan,
							cashbackAmount: loan.cashbackAmount === null ? null : Number(loan.cashbackAmount),
							installmentAmount: Number(loan.installmentAmount),
							interestRate: Number(loan.interestRate),
							paidInstallments: Number(loan.paidInstallments),
							principalAmount: Number(loan.principalAmount),
							remainingInstallments: outstanding
								? outstanding.length
								: Number(loan.remainingInstallments),
							remainingPrincipal: Number(loan.remainingPrincipal),
							remainingTotal: outstanding
								? loanScheduleTotal(outstanding, String(loan.currency ?? "BRL"))
								: Number(loan.remainingTotal),
							totalPaid: Number(loan.totalPaid),
							...(loan.contractBook ? loanContractSummary(loan.contractBook) : {}),
						};
					});
				},
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			return cached.value;
		},
		{
			detail: { operationId: "getLoans", tags: ["Loans"] },
			query: t.Object({}),
		},
	)
	.get(
		"/:id",
		async ({ params, request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const cached = await distributedCache.remember(
				userId,
				"loans:detail",
				viewCacheParameters(view, { id: params.id, version: 4 }),
				async () => {
					const scope = { actor: "$1", owners: "$3" };
					const [loan] = await queryRaw<LoanDetailRow>(
						`SELECT ${loanColumns.map(column => `loan."${column}"`).join(",")}, loan."userId" AS "ownerId", ${accessSql("loan", "Loan", scope)} AS "access" FROM "Loan" loan WHERE loan."id"=$2 AND ${loanScopeSql(view, "loan", scope)} LIMIT 1`,
						[view.actorId, params.id, view.ownerIds],
					);

					if (!loan) {
						throw new HttpException("Loan not found", 404);
					}

					return {
						...loan,
						installmentAmount: Number(loan.installmentAmount),
						interestRate: Number(loan.interestRate),
						principalAmount: Number(loan.principalAmount),
					};
				},
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			return cached.value;
		},
		{
			detail: { operationId: "getLoansById", tags: ["Loans"] },
			params: t.Object({
				id: t.String({ maxLength: 36, minLength: 1 }),
			}),
		},
	)
	.get(
		"/:id/payments",
		async ({ params, query, request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const limit = query.limit ?? 50;
			const filterHash = paymentFilterHash(view.key ? `${userId}:${view.key}` : userId, params.id);
			const cursor = decodePaymentCursor(query.cursor, filterHash);
			const cached = await distributedCache.remember(
				userId,
				"loans:installments",
				viewCacheParameters(view, { cursor: query.cursor, limit, loanId: params.id, version: 4 }),
				async () => {
					await visibleLoanOwner(view, params.id);
					const payments = await queryRows(
						db.sql.public.LoanPayment.select(...loanPaymentColumns)
							.where((fields, functions) =>
								functions.and(
									functions.eq(fields.loanId, params.id),
									...(cursor
										? [
												functions.or(
													functions.gt(
														fields.installmentNumber,
														cursor.installmentNumber,
													),
													functions.and(
														functions.eq(
															fields.installmentNumber,
															cursor.installmentNumber,
														),
														functions.gt(fields.id, cursor.id),
													),
												),
											]
										: []),
								),
							)
							.orderBy("installmentNumber", { direction: "asc" })
							.orderBy("id", { direction: "asc" })
							.limit(limit + 1)
							.build(),
					);
					return paymentPage(
						payments.map(payment => ({
							...payment,
							accountAmount:
								payment.accountAmount === null ? null : Number(payment.accountAmount),
							advanceType: payment.advanceType as "FRONT" | "BACK" | null,
							dueDate: new Date(payment.dueDate).toISOString(),
							interestPaid: Number(payment.interestPaid),
							paidDate: payment.paidDate ? new Date(payment.paidDate).toISOString() : null,
							principalPaid: Number(payment.principalPaid),
							totalPaid: Number(payment.totalPaid),
						})),
						limit,
						filterHash,
					);
				},
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			return cached.value;
		},
		{
			detail: { operationId: "getLoansByIdPayments", tags: ["Loans"] },
			params: t.Object({ id: t.String({ maxLength: 36, minLength: 1 }) }),
			query: t.Object({
				cursor: t.Optional(t.String()),
				limit: t.Optional(t.Integer({ maximum: 100, minimum: 1 })),
			}),
			response: LoanPaymentPageReturn,
		},
	)

	.get(
		"/:id/early-payoff",
		async ({ params, query, request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			// Only the stored inputs are cached (invalidated with every loan mutation); the payoff
			// itself depends on the request date and is always computed.
			const cached = await distributedCache.remember(
				userId,
				"loans:installments",
				viewCacheParameters(view, { kind: "early-payoff-inputs", loanId: params.id, version: 1 }),
				async () => {
					await visibleLoanOwner(view, params.id);
					const loan = await queryFirst(
						db.sql.public.Loan.select(...loanColumns)
							.where((fields, functions) => functions.eq(fields.id, params.id))
							.limit(1)
							.build(),
					);

					if (!loan) {
						throw new HttpException("Loan not found", 404);
					}

					return { loan, paidPaymentCount: await loanPaymentTotals(params.id) };
				},
			);
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			const { loan, paidPaymentCount } = cached.value;
			const paidInstallments = Number(paidPaymentCount?.count ?? 0);

			const targetDate = query.targetDate ? new Date(query.targetDate) : businessNow();
			const advanceType = query.advanceType ?? "BACK";

			const payoff = calculateEarlyPayoff(
				{
					amortization: loan.amortization as "PRICE" | "SAC",
					firstDueDate: new Date(loan.firstDueDate),
					interestRate: Number(loan.interestRate),
					principalAmount: Number(loan.principalAmount),
					startDate: new Date(loan.startDate),
					totalInstallments: loan.totalInstallments,
				},
				paidInstallments,
				targetDate,
				advanceType,
				Number(paidPaymentCount?.principal ?? 0),
				Number(paidPaymentCount?.interest ?? 0),
			);

			return {
				advanceType,
				currency: loan.currency,
				loanId: loan.id,
				paidInstallments,
				targetDate,
				...payoff,
			};
		},
		{
			detail: { operationId: "getLoansByIdEarlyPayoff", tags: ["Loans"] },
			params: t.Object({
				id: t.String({ maxLength: 36, minLength: 1 }),
			}),
			query: t.Object({
				advanceType: t.Optional(AdvanceType),
				targetDate: t.Optional(t.String()),
			}),
		},
	)
	.post(
		"/",
		async ({ body, request }) => {
			const userId = await resolveCreateOwner(await requireUserId(request), { ownerId: body.ownerId });
			return withRawTransaction(async () => {
				await visibleInstitution(userId, body.institutionId);
				const currency = body.currency
					? await assertSupportedCurrency(body.currency)
					: await defaultCurrency(userId, request.headers.get("x-currency"));
				const schedule = calculateLoanSchedule(
					body.principalAmount,
					body.interestRate,
					body.totalInstallments,
					body.amortization ?? "PRICE",
					new Date(body.startDate),
					new Date(body.firstDueDate),
					currency,
				);
				const installmentAmount = schedule[0].total;
				assertLoanPurchaseInput(body);
				const originalTotal = roundMoney(
					schedule.reduce((sum, inst) => sum + inst.total, 0),
					currency,
				);
				const reward = await loanRewardSnapshot(
					body,
					userId,
					originalTotal,
					currency,
					body.startDate,
				);

				const loan = await queryFirst(
					db.sql.public.Loan.insert([
						{
							amortization: body.amortization ?? "PRICE",
							currency,
							description: body.description,
							dueDay: body.dueDay,
							firstDueDate: body.firstDueDate,
							installmentAmount: String(installmentAmount),
							institutionId: body.institutionId,
							interestRate: String(body.interestRate),
							lender: body.lender,
							principalAmount: String(body.principalAmount),
							startDate: body.startDate,
							storeName: body.storeName?.trim() || null,
							time: body.time ?? null,
							totalInstallments: body.totalInstallments,
							userId,
							...reward,
						},
					])
						.returning(...loanColumns)
						.build(),
				);
				if (!loan) throw new HttpException("Loan not created", 500);

				const paymentEntries = schedule.map(inst => ({
					currency,
					dueDate: inst.dueDate.toISOString().slice(0, 10),
					installmentNumber: inst.installmentNumber,
					interestPaid: String(inst.interest),
					loanId: loan.id,
					principalPaid: String(inst.principal),
					totalPaid: String(inst.total),
				}));

				if (paymentEntries.length > 0)
					await executeStatement(db.sql.public.LoanPayment.insert(paymentEntries).build());
				if (body.tags?.length)
					await replaceEntityTags({
						entityIds: [loan.id],
						entityType: tagEntityType.loan,
						tags: body.tags,
						userId,
					});

				return loan;
			});
		},
		{
			body: t.Object({
				amortization: t.Optional(AmortizationType),
				cashbackAccountId: t.Optional(t.Nullable(t.String({ maxLength: 36 }))),
				cashbackRate: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0, maximum: 100 }))),
				currency: t.Optional(t.String({ maxLength: 3, minLength: 3 })),
				description: t.Optional(t.String({ maxLength: 500 })),
				dueDay: t.Number({ maximum: 31, minimum: 1 }),
				firstDueDate: t.String(),
				installmentAmount: t.Optional(t.Number()),
				institutionId: t.String({ maxLength: 36, minLength: 1 }),
				interestRate: t.Number({ minimum: 0 }),
				lender: t.String({ maxLength: 100, minLength: 1 }),
				ownerId: t.Optional(t.String({ maxLength: 36 })),
				principalAmount: t.Number({ exclusiveMinimum: 0 }),
				startDate: t.String(),
				storeName: t.Optional(t.Nullable(t.String({ maxLength: 200 }))),
				tags: t.Optional(t.Array(t.String({ maxLength: 50 }), { maxItems: 20 })),
				time: t.Optional(t.Nullable(t.String({ maxLength: 12 }))),
				totalInstallments: t.Integer({ maximum: 1200, minimum: 1 }),
			}),
			detail: { operationId: "postLoans", tags: ["Loans"] },
		},
	)
	.get(
		"/:id/next-payment",
		async ({ params, query, request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const cached = await distributedCache.remember(
				userId,
				"loans:installments",
				viewCacheParameters(view, {
					advanceType: query.advanceType,
					kind: "next-payment",
					loanId: params.id,
					version: 1,
				}),
				async () => {
					await visibleLoanOwner(view, params.id);
					const payment = await queryFirst(
						db.sql.public.LoanPayment.select(...loanPaymentColumns)
							.where((fields, functions) =>
								functions.and(
									functions.eq(fields.loanId, params.id),
									functions.raw`${fields.paidDate} IS NULL`.returns("pg/bool@1"),
								),
							)
							.orderBy("installmentNumber", {
								direction: query.advanceType === "BACK" ? "desc" : "asc",
							})
							.limit(1)
							.build(),
					);
					if (!payment) return null;
					return {
						...payment,
						accountAmount: payment.accountAmount === null ? null : Number(payment.accountAmount),
						advanceType: payment.advanceType as "FRONT" | "BACK" | null,
						dueDate: new Date(payment.dueDate).toISOString(),
						interestPaid: Number(payment.interestPaid),
						paidDate: payment.paidDate ? new Date(payment.paidDate).toISOString() : null,
						principalPaid: Number(payment.principalPaid),
						totalPaid: Number(payment.totalPaid),
					};
				},
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return undefined as never;
			}
			return cached.value;
		},
		{
			detail: { operationId: "getLoansByIdNextPayment" },
			params: t.Object({ id: t.String({ maxLength: 36, minLength: 1 }) }),
			query: t.Object({ advanceType: t.Optional(AdvanceType) }),
			response: t.Nullable(LoanPaymentReturn),
		},
	)

	.post(
		"/:id/payments/:installmentNumber/pay",
		async ({ params, body, request }) => {
			// Owner of the loan: the actor, or the owner who shared it with EDIT permission.
			const userId = await requireEditableOwner("Loan", params.id, await requireUserId(request));
			return withRawTransaction(async () => {
				await assertDirectOwnership("Loan", params.id, userId);
				await queryRows(
					db.sql.public.Loan.select("id")
						.where((fields, ops) =>
							ops.and(ops.eq(fields.id, params.id), ops.eq(fields.userId, userId)),
						)
						.forUpdate()
						.build(),
				);
				const versioned = await queryFirst(
					db.sql.public.Loan.select("contractBook")
						.where((fields, ops) => ops.eq(fields.id, params.id))
						.build(),
				);
				if (versioned?.contractBook)
					throw new HttpException("Use os pagamentos do contrato atualizado", 409);
				if (body.financialAccountId)
					await assertBalanceAccountOwnership(body.financialAccountId, userId);
				const payment = await queryFirst(
					db.sql.public.LoanPayment.select(...loanPaymentColumns)
						.where((fields, functions) =>
							functions.and(
								functions.eq(fields.loanId, params.id),
								functions.eq(fields.installmentNumber, Number(params.installmentNumber)),
							),
						)
						.limit(1)
						.build(),
				);

				if (!payment) {
					throw new HttpException("Payment not found", 404);
				}

				if (payment.paidDate) {
					throw new HttpException("Payment already made", 400);
				}

				const paidDateKey = body.paidDate
					? new Date(body.paidDate).toISOString().slice(0, 10)
					: await userFinancialDate(userId);
				const paidDate = body.paidDate
					? new Date(body.paidDate)
					: new Date(`${paidDateKey}T00:00:00`);
				const accountCurrency = body.financialAccountId
					? (
							await resolveAccountAsset(body.financialAccountId, undefined, {
								fiatOnly: true,
								userId,
							})
						).assetCode
					: null;
				const [accountAmount] = await loanAccountAmounts(
					[Number(payment.totalPaid)],
					payment.currency,
					accountCurrency,
					body.accountAmount,
					(from, to) => getCurrencyRate(paidDateKey, from, to),
				);
				const updatedPayment = await queryFirst(
					db.sql.public.LoanPayment.update({
						accountAmount: nullableNumeric(accountAmount),
						accountCurrency,
						advanceType: body.advanceType,
						financialAccountId: body.financialAccountId,
						isAdvanced: body.isAdvanced ?? false,
						paidDate: paidDateKey,
						updatedAt: new Date(),
					})
						.where((fields, functions) => functions.eq(fields.id, payment.id))
						.returning(...loanPaymentColumns)
						.build(),
				);
				if (!updatedPayment) throw new HttpException("Payment not found", 404);
				if (body.financialAccountId)
					await enqueueAccountYieldRecalculation(
						body.financialAccountId,
						paidDate,
						`loan-payment:${payment.id}`,
					);

				return {
					...updatedPayment,
					accountAmount:
						updatedPayment.accountAmount === null ? null : Number(updatedPayment.accountAmount),
					interestPaid: Number(updatedPayment.interestPaid),
					principalPaid: Number(updatedPayment.principalPaid),
					totalPaid: Number(updatedPayment.totalPaid),
				};
			});
		},
		{
			body: t.Object({
				accountAmount: t.Optional(t.Number({ minimum: 0 })),
				advanceType: t.Optional(AdvanceType),
				financialAccountId: t.Optional(t.String({ maxLength: 36, minLength: 1 })),
				isAdvanced: t.Optional(t.Boolean()),
				paidDate: t.Optional(t.String()),
			}),
			detail: { operationId: "postLoansByIdPaymentsByInstallmentNumberPay", tags: ["Loans"] },
			params: t.Object({
				id: t.String({ maxLength: 36, minLength: 1 }),
				installmentNumber: t.String(),
			}),
		},
	)
	.post(
		"/:id/advance",
		async ({ params, body, request }) => {
			// Owner of the loan: the actor, or the owner who shared it with EDIT permission.
			const userId = await requireEditableOwner("Loan", params.id, await requireUserId(request));
			return withRawTransaction(async () => {
				await assertDirectOwnership("Loan", params.id, userId);
				await queryRows(
					db.sql.public.Loan.select("id")
						.where((fields, ops) =>
							ops.and(ops.eq(fields.id, params.id), ops.eq(fields.userId, userId)),
						)
						.forUpdate()
						.build(),
				);
				const versioned = await queryFirst(
					db.sql.public.Loan.select("contractBook")
						.where((fields, ops) => ops.eq(fields.id, params.id))
						.build(),
				);
				if (versioned?.contractBook)
					throw new HttpException("Use os pagamentos do contrato atualizado", 409);
				if (body.financialAccountId)
					await assertBalanceAccountOwnership(body.financialAccountId, userId);
				const loan = await queryFirst(
					db.sql.public.Loan.select("id", "currency")
						.where((fields, functions) => functions.eq(fields.id, params.id))
						.limit(1)
						.build(),
				);

				if (!loan) {
					throw new HttpException("Loan not found", 404);
				}

				// Get unpaid installments
				const unpaidPayments = await queryRows(
					db.sql.public.LoanPayment.select(...loanPaymentColumns)
						.where((fields, functions) =>
							functions.and(
								functions.eq(fields.loanId, params.id),
								functions.raw`${fields.paidDate} IS NULL`.returns("pg/bool@1"),
							),
						)
						.orderBy("installmentNumber", {
							direction: body.advanceType === "FRONT" ? "asc" : "desc",
						})
						.limit(body.installmentsToAdvance)
						.build(),
				);

				if (body.expectedPaymentId && unpaidPayments[0]?.id !== body.expectedPaymentId)
					throw new HttpException("Parcela mudou; abra pagamento novamente", 409);
				if (unpaidPayments.length === 0) {
					throw new HttpException("No unpaid installments to advance", 400);
				}

				// Mark installments as paid with advance
				const paidDateKey = body.paidDate
					? new Date(body.paidDate).toISOString().slice(0, 10)
					: await userFinancialDate(userId);
				const paidDate = body.paidDate
					? new Date(body.paidDate)
					: new Date(`${paidDateKey}T00:00:00`);

				const accountCurrency = body.financialAccountId
					? (
							await resolveAccountAsset(body.financialAccountId, undefined, {
								fiatOnly: true,
								userId,
							})
						).assetCode
					: null;
				const amounts = await loanAccountAmounts(
					unpaidPayments.map(payment => Number(payment.totalPaid)),
					loan.currency,
					accountCurrency,
					body.accountAmount,
					(from, to) => getCurrencyRate(paidDateKey, from, to),
				);
				for (const [index, payment] of unpaidPayments.entries())
					await executeStatement(
						db.sql.public.LoanPayment.update({
							accountAmount: nullableNumeric(amounts[index]),
							accountCurrency,
							advanceType: body.advanceType,
							financialAccountId: body.financialAccountId,
							isAdvanced: true,
							paidDate: paidDateKey,
							updatedAt: new Date(),
						})
							.where((fields, functions) => functions.eq(fields.id, payment.id))
							.build(),
					);

				if (body.financialAccountId)
					await enqueueAccountYieldRecalculation(
						body.financialAccountId,
						paidDate,
						`loan-advance:${unpaidPayments.map(payment => payment.id).join(":")}`,
					);

				// Calculate total paid
				const totalPaid = unpaidPayments.reduce((sum, p) => sum + Number(p.totalPaid), 0);

				return {
					accountAmount: accountCurrency
						? amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0)
						: null,
					accountCurrency,
					advancedInstallments: unpaidPayments.length,
					advanceType: body.advanceType,
					currency: loan.currency,
					totalPaid,
				};
			});
		},
		{
			body: t.Object({
				accountAmount: t.Optional(t.Number({ minimum: 0 })),
				advanceType: AdvanceType,
				expectedPaymentId: t.Optional(t.String({ maxLength: 36, minLength: 1 })),
				financialAccountId: t.Optional(t.String({ maxLength: 36, minLength: 1 })),
				installmentsToAdvance: t.Integer({ maximum: 1200, minimum: 1 }),
				paidDate: t.Optional(t.String()),
			}),
			detail: { operationId: "postLoansByIdAdvance", tags: ["Loans"] },
			params: t.Object({
				id: t.String({ maxLength: 36, minLength: 1 }),
			}),
		},
	)
	.get(
		"/:id/history",
		async ({ params, query, request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const limit = Math.min(query.limit ?? 50, 100);
			const filterHash = paginationFilterHash(view.key ? `${userId}:${view.key}` : userId, {
				loanId: params.id,
			});
			const cursor = decodePaginationCursor(query.cursor, filterHash, isLoanHistoryCursor);
			const cached = await distributedCache.remember(
				userId,
				"loans:history",
				viewCacheParameters(view, { cursor: query.cursor, limit, loanId: params.id, version: 4 }),
				async () => {
					await visibleLoanOwner(view, params.id);
					const history = await queryRows(
						db.sql.public.LoanHistory.select(
							"id",
							"loanId",
							"field",
							"oldValue",
							"newValue",
							"changedAt",
						)
							.where((fields, functions) =>
								functions.and(
									functions.eq(fields.loanId, params.id),
									...(cursor
										? [
												functions.or(
													functions.lt(
														fields.changedAt,
														new Date(cursor.changedAt),
													),
													functions.and(
														functions.eq(
															fields.changedAt,
															new Date(cursor.changedAt),
														),
														functions.lt(fields.id, cursor.id),
													),
												),
											]
										: []),
								),
							)
							.orderBy("changedAt", { direction: "desc" })
							.orderBy("id", { direction: "desc" })
							.limit(limit + 1)
							.build(),
					);
					const hasMore = history.length > limit;
					const items = history.slice(0, limit);
					const last = items.at(-1);
					return {
						hasMore,
						items,
						nextCursor:
							hasMore && last
								? encodePaginationCursor({
										filterHash,
										value: { changedAt: last.changedAt.toISOString(), id: last.id },
									})
								: null,
					};
				},
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			return cached.value;
		},
		{
			detail: { operationId: "getLoansByIdHistory", tags: ["Loans"] },
			params: t.Object({
				id: t.String({ maxLength: 36, minLength: 1 }),
			}),
			query: t.Object({
				cursor: t.Optional(t.String()),
				limit: t.Optional(t.Integer({ maximum: 100, minimum: 1 })),
			}),
		},
	);

export const LoansController = new Elysia().use(LoanContractsController).use(LegacyLoansController);
