import { civilDate } from "@zaimu/finance/financial-indicators";
import { loanAccountAmounts } from "@zaimu/finance/loan";
import {
	activeLoanVersion,
	applyLoanSimulation,
	buildContractSchedule,
	outstandingLoanSchedule,
	recordLoanPayment,
	restructureLoanContract,
	reverseLoanReceipt,
	simulateLoanOperation,
} from "@zaimu/finance/loan-contract";
import { packLoanPlannerSnapshot } from "@zaimu/finance/loan-planner-runtime";
import { businessNow } from "@zaimu/finance/time-zone";
import { Elysia, t } from "elysia";
import { assertFiatHolding, resolveAccountAsset } from "~/modules/accounts/application/account-assets";
import { assertBalanceAccountOwnership, requireUserId } from "~/modules/auth";
import { requireEditableOwner, resolveCreateOwner } from "~/modules/auth/ownership";
import { ownView, requireViewContext, type ViewContext } from "~/modules/auth/view-context";
import { getCurrencyRate } from "~/modules/currencies/infra/currency-exchange";
import { backfillLinkedLoan } from "~/modules/recurring/application/backfill-linked-loan";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import { viewCacheParameters } from "~/modules/sharing/application/shared-scope";
import { replaceEntityTags, tagEntityType } from "~/modules/tags/application/tag-assignments";
import { HttpException } from "~/shared/errors";
import { distributedCache } from "~/shared/infra/cache";
import {
	db,
	executeStatement,
	queryFirst,
	queryRaw,
	queryRows,
	withRawTransaction,
} from "~/shared/infra/sql";
import { deleteLoan } from "../../application/delete-loan";
import {
	insertLoanBook,
	loadLoanBook,
	loadViewLoanBook,
	loanReferenceContext,
	saveLoanBook,
} from "../../application/loan-contracts";
import { setLoanDebtPerson } from "../../application/loan-debt";
import {
	attachTransactionToLatestReceipt,
	createLoanPaymentTransaction,
	deleteLoanPaymentTransaction,
} from "../../application/loan-payment-transactions";
import { loanPlannerContext } from "../../application/loan-planner-context";
import { assertLoanPurchaseInput } from "../../application/loan-purchase";
import { setLoanRecurrence } from "../../application/loan-recurrence";
import { associateTransactionWithLoan } from "../../application/loan-transaction-association";
import {
	LoanBookingDTO,
	LoanContractBookDTO,
	LoanContractTermsDTO,
	LoanSimulationInputDTO,
	LoanSimulationReturn,
} from "./LoanContractDTO";

const lenderName = async (userId: string, loanId: string) =>
	(
		await queryFirst(
			db.sql.public.Loan.select("lender")
				.where((fields, ops) => ops.and(ops.eq(fields.id, loanId), ops.eq(fields.userId, userId)))
				.build(),
		)
	)?.lender ?? "Empréstimo";
const Params = t.Object({ id: t.String({ maxLength: 36, minLength: 1 }) });
const booking = async (
	userId: string,
	loanCurrency: string,
	amount: number,
	date: string,
	body: typeof LoanBookingDTO.static,
) => {
	if (body.accountId) await assertBalanceAccountOwnership(body.accountId, userId);
	const accountCurrency = body.accountId
		? (await resolveAccountAsset(body.accountId, undefined, { fiatOnly: true, userId })).assetCode
		: null;
	const [accountAmount] = await loanAccountAmounts(
		[amount],
		loanCurrency,
		accountCurrency,
		body.accountAmount ?? undefined,
		(from, to) => getCurrencyRate(new Date(date), from, to),
	);
	return { accountAmount: accountAmount ?? null, accountCurrency, accountId: body.accountId, id: body.id };
};
// The contract is a pure function of the Loan/LoanPayment rows, which every mutation path
// invalidates through the "loan" aggregate ("loans:detail").
const cachedLoanBook = (view: ViewContext, id: string) =>
	distributedCache.remember(
		view.actorId,
		"loans:detail",
		viewCacheParameters(view, { id, kind: "contract", version: 1 }),
		() => loadViewLoanBook(view, id),
	);
export const LoanContractsController = new Elysia({ detail: { tags: ["Loans"] }, prefix: "/loans" })
	.get(
		"/planner/context",
		async ({ request, query, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			// Inputs are loans, accounts, movements, schedules, debts, cards and currency preferences,
			// whose mutations all invalidate "dashboard" (see cacheInvalidationMatrix).
			const cached = await distributedCache.remember(
				userId,
				"dashboard",
				viewCacheParameters(view, { currency: query.currency, kind: "loan-planner-context-v4" }),
				async () => packLoanPlannerSnapshot(await loanPlannerContext(userId, query.currency, view)),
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
			query: t.Object({ currency: t.String({ maxLength: 3, minLength: 3 }) }),
			response: t.Object({
				capturedAt: t.String(),
				conversionRates: t.Unknown(),
				holidays: t.Unknown(),
				input: t.Unknown(),
				observations: t.Optional(t.Unknown()),
				projections: t.Unknown(),
				taxDefinitions: t.Unknown(),
				yieldAccounts: t.Unknown(),
			}),
		},
	)
	.get(
		"/scenarios",
		async ({ request }) => {
			const userId = await requireUserId(request);
			return queryRows(
				db.sql.public.LoanScenario.select(
					"id",
					"userId",
					"name",
					"parameters",
					"summary",
					"createdAt",
					"updatedAt",
				)
					.where((fields, ops) => ops.eq(fields.userId, userId))
					.orderBy("updatedAt", { direction: "desc" })
					.build(),
			);
		},
		{
			response: t.Array(
				t.Object({
					createdAt: t.Date(),
					id: t.String(),
					name: t.String(),
					parameters: t.Unknown(),
					summary: t.Unknown(),
					updatedAt: t.Date(),
					userId: t.String(),
				}),
			),
		},
	)
	.post(
		"/scenarios",
		async ({ request, body }) => {
			const userId = await requireUserId(request);
			if (!body.name.trim()) throw new HttpException("Informe nome do cenário", 400);
			const [saved] = await queryRaw(
				'INSERT INTO "LoanScenario" ("id","userId","name","parameters","summary","updatedAt") VALUES ($1,$2,$3,$4::json,$5::json,NOW()) ON CONFLICT ("id") DO UPDATE SET "name"=EXCLUDED."name","parameters"=EXCLUDED."parameters","summary"=EXCLUDED."summary","updatedAt"=NOW() WHERE "LoanScenario"."userId"=$2 RETURNING "id"',
				[
					body.id,
					userId,
					body.name.trim(),
					JSON.stringify(body.parameters),
					JSON.stringify(body.summary),
				],
			);
			if (!saved) throw new HttpException("Cenário indisponível", 404);
			return { id: body.id };
		},
		{
			body: t.Object({
				id: t.String({ maxLength: 36, minLength: 1 }),
				name: t.String({ maxLength: 150, minLength: 1 }),
				parameters: t.Unknown(),
				summary: t.Unknown(),
			}),
			response: t.Object({ id: t.String() }),
		},
	)
	.delete(
		"/scenarios/:id",
		async ({ request, params }) => {
			const userId = await requireUserId(request);
			await executeStatement(
				db.sql.public.LoanScenario.delete()
					.where((fields, ops) =>
						ops.and(ops.eq(fields.id, params.id), ops.eq(fields.userId, userId)),
					)
					.build(),
			);
			return { success: true };
		},
		{ params: Params, response: t.Object({ success: t.Boolean() }) },
	)
	.get(
		"/:id/contract",
		async ({ params, request, set }) => {
			const cached = await cachedLoanBook(await requireViewContext(request), params.id);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return undefined as never;
			}
			return cached.value;
		},
		{ params: Params, response: LoanContractBookDTO },
	)
	.post(
		"/contracts",
		async ({ body, request }) => {
			const userId = await resolveCreateOwner(await requireUserId(request), {
				accountIds: [body.disbursementAccountId],
				ownerId: body.ownerId,
			});
			const context = await loanReferenceContext(businessNow().toISOString().slice(0, 10));
			return withRawTransaction(async () => {
				const book = await insertLoanBook(
					userId,
					body.institutionId ?? null,
					body.terms,
					body.description,
					context.reference,
					body,
				);
				if (body.disbursementAccountId && body.disbursementTransactionId)
					throw new HttpException("Selecione apenas criar ou vincular crédito", 400);
				if (body.disbursementAccountId) {
					await assertBalanceAccountOwnership(body.disbursementAccountId, userId);
					const currency = (
						await assertFiatHolding(body.disbursementAccountId, body.terms.currency, userId)
					).assetCode;
					if (currency !== body.terms.currency)
						throw new HttpException("Crédito recebido exige conta na moeda do contrato", 400);
					const id = crypto.randomUUID();
					await executeStatement(
						db.sql.public.Transaction.insert([
							{
								amount: String(body.terms.principalAmount),
								bookingCurrency: currency,
								date: body.terms.startDate,
								description: "Crédito de empréstimo",
								destinationFinancialAccountId: body.disbursementAccountId,
								id,
								type: "INCOME",
								updatedAt: new Date(),
								userId,
							},
						]).build(),
					);
					book.disbursementTransactionId = id;
					await saveLoanBook(userId, book);
					await enqueueAccountYieldRecalculation(
						body.disbursementAccountId,
						new Date(`${body.terms.startDate}T00:00:00`),
						`transaction:${id}`,
					);
				}
				if (body.disbursementTransactionId) {
					const transaction = await queryFirst(
						db.sql.public.Transaction.select("id")
							.where((fields, ops) =>
								ops.and(
									ops.eq(fields.id, body.disbursementTransactionId!),
									ops.eq(fields.userId, userId),
									ops.eq(fields.type, "INCOME"),
									ops.eq(fields.bookingCurrency, body.terms.currency),
									ops.eq(fields.amount, String(body.terms.principalAmount)),
								),
							)
							.forUpdate()
							.build(),
					);
					if (!transaction) throw new HttpException("Crédito recebido incompatível", 400);
					const [linked] = await queryRaw(
						`SELECT "id" FROM "Loan" WHERE "contractBook"->>'disbursementTransactionId'=$1`,
						[transaction.id],
					);
					if (linked) throw new HttpException("Crédito já associado", 409);
					book.disbursementTransactionId = transaction.id;
					await saveLoanBook(userId, book);
				}
				return book;
			});
		},
		{
			body: t.Object({
				cashbackAccountId: t.Optional(t.Nullable(t.String({ maxLength: 36 }))),
				cashbackRate: t.Optional(t.Nullable(t.Number({ exclusiveMinimum: 0, maximum: 100 }))),
				description: t.Optional(t.String({ maxLength: 500 })),
				disbursementAccountId: t.Optional(t.String({ maxLength: 36 })),
				disbursementTransactionId: t.Optional(t.String({ maxLength: 36 })),
				institutionId: t.Optional(t.Nullable(t.String({ maxLength: 36, minLength: 1 }))),
				ownerId: t.Optional(t.String({ maxLength: 36 })),
				storeName: t.Optional(t.Nullable(t.String({ maxLength: 200 }))),
				tags: t.Optional(t.Array(t.String({ maxLength: 50 }), { maxItems: 20 })),
				terms: LoanContractTermsDTO,
				time: t.Optional(t.Nullable(t.String({ maxLength: 12 }))),
			}),
			response: LoanContractBookDTO,
		},
	)
	.patch(
		"/:id/contract",
		async ({ params, body, request }) => {
			const userId = await requireEditableOwner("Loan", params.id, await requireUserId(request));
			const effectiveDate = businessNow().toISOString().slice(0, 10);
			const context = await loanReferenceContext(effectiveDate);
			return withRawTransaction(async () => {
				const book = await loadLoanBook(userId, params.id, true);
				if (book.revision !== body.expectedRevision)
					throw new HttpException("Contrato mudou; revise alterações", 409);
				if (book.receipts.length && body.terms.currency !== activeLoanVersion(book).terms.currency)
					throw new HttpException("Moeda do histórico não pode mudar", 400);
				const remaining = outstandingLoanSchedule(book).reduce((sum, row) => sum + row.principal, 0);
				if (book.receipts.length && Math.abs(body.terms.principalAmount - remaining) > 0.005)
					throw new HttpException(
						"Edição deve preservar principal restante; use renegociação",
						400,
					);
				civilDate(effectiveDate);
				if (effectiveDate < activeLoanVersion(book).effectiveDate)
					throw new HttpException("Alteração anterior ao histórico do contrato", 400);
				book.institutionId = body.institutionId;
				book.revision++;
				book.versions.push({
					effectiveDate,
					reason: "EDIT",
					revision: book.revision,
					schedule: buildContractSchedule(body.terms, book.revision, context.reference),
					terms: body.terms,
				});
				await saveLoanBook(userId, book);
				return book;
			});
		},
		{
			body: t.Object({
				expectedRevision: t.Integer(),
				institutionId: t.String({ maxLength: 36, minLength: 1 }),
				terms: LoanContractTermsDTO,
			}),
			params: Params,
			response: LoanContractBookDTO,
		},
	)
	.patch(
		"/:id/purchase",
		async ({ params, body, request }) => {
			const userId = await requireEditableOwner("Loan", params.id, await requireUserId(request));
			assertLoanPurchaseInput({ time: body.time });
			await withRawTransaction(async () => {
				await queryRaw(
					'UPDATE "Loan" SET "storeName"=$1,"time"=$2,"updatedAt"=now() WHERE "id"=$3 AND "userId"=$4',
					[body.storeName?.trim() || null, body.time || null, params.id, userId],
				);
				await replaceEntityTags({
					entityIds: [params.id],
					entityType: tagEntityType.loan,
					tags: body.tags ?? [],
					userId,
				});
			});
			return {
				storeName: body.storeName?.trim() || null,
				tags: body.tags ?? [],
				time: body.time || null,
			};
		},
		{
			body: t.Object({
				storeName: t.Nullable(t.String({ maxLength: 200 })),
				tags: t.Optional(t.Array(t.String({ maxLength: 50 }), { maxItems: 20 })),
				time: t.Nullable(t.String({ maxLength: 12 })),
			}),
			params: Params,
			response: t.Object({
				storeName: t.Nullable(t.String()),
				tags: t.Array(t.String()),
				time: t.Nullable(t.String()),
			}),
		},
	)
	.patch(
		"/:id/debt",
		async ({ params, body, request }) => {
			const userId = await requireEditableOwner("Loan", params.id, await requireUserId(request));
			await withRawTransaction(async () => {
				const book = await loadLoanBook(userId, params.id, true);
				await setLoanDebtPerson(userId, book, body.debtPersonId, (owner, id) =>
					loadLoanBook(owner, id),
				);
			});
			return { debtPersonId: body.debtPersonId };
		},
		{
			body: t.Object({ debtPersonId: t.Nullable(t.String({ maxLength: 36, minLength: 1 })) }),
			params: Params,
			response: t.Object({ debtPersonId: t.Nullable(t.String()) }),
		},
	)
	.patch(
		"/:id/recurrence",
		async ({ params, body, request }) => {
			const userId = await requireUserId(request);
			const backfilled = await withRawTransaction(async () => {
				await setLoanRecurrence(userId, params.id, body.recurrenceId);
				// Linking posts the payments the salary already covered, unless explicitly declined.
				return body.recurrenceId && body.backfill !== false
					? backfillLinkedLoan(userId, params.id)
					: 0;
			});
			return { backfilled, recurrenceId: body.recurrenceId };
		},
		{
			body: t.Object({
				backfill: t.Optional(t.Boolean()),
				recurrenceId: t.Nullable(t.String({ maxLength: 36, minLength: 1 })),
			}),
			params: Params,
			response: t.Object({ backfilled: t.Integer(), recurrenceId: t.Nullable(t.String()) }),
		},
	)
	.post(
		"/:id/restructure",
		async ({ params, body, request }) => {
			const userId = await requireEditableOwner("Loan", params.id, await requireUserId(request));
			const context = await loanReferenceContext(body.terms.startDate);
			return withRawTransaction(async () => {
				const book = await loadLoanBook(userId, params.id, true);
				const created = await insertLoanBook(
					userId,
					body.institutionId,
					body.terms,
					undefined,
					context.reference,
				);
				const pair = restructureLoanContract(
					book,
					{ ...body, receiptId: crypto.randomUUID(), successorId: created.loanId },
					context.reference,
				);
				await saveLoanBook(userId, pair.source);
				await saveLoanBook(userId, pair.successor);
				return pair;
			});
		},
		{
			body: t.Object({
				expectedRevision: t.Integer(),
				institutionId: t.String({ maxLength: 36, minLength: 1 }),
				kind: t.Union([t.Literal("RENEGOTIATE"), t.Literal("PORTABILITY")]),
				settlementAmount: t.Number({ exclusiveMinimum: 0 }),
				terms: LoanContractTermsDTO,
			}),
			params: Params,
			response: t.Object({ source: LoanContractBookDTO, successor: LoanContractBookDTO }),
		},
	)

	.post(
		"/:id/simulate",
		async ({ params, body, request }) => {
			const book = structuredClone(
				(await cachedLoanBook(ownView(await requireUserId(request)), params.id)).value,
			);
			const context = await loanReferenceContext(businessNow().toISOString().slice(0, 10));
			return simulateLoanOperation(book, body, context.reference);
		},
		{ body: LoanSimulationInputDTO, params: Params, response: LoanSimulationReturn },
	)
	.post(
		"/:id/execute",
		async ({ params, body, request }) => {
			const userId = await requireEditableOwner("Loan", params.id, await requireUserId(request));
			const context = await loanReferenceContext(businessNow().toISOString().slice(0, 10));
			return withRawTransaction(async () => {
				const book = await loadLoanBook(userId, params.id, true);
				const payment = await booking(
					userId,
					activeLoanVersion(book).terms.currency,
					body.simulation.amount,
					body.simulation.input.date,
					body.booking,
				);
				if (body.simulation.input.quotedAmount === undefined)
					throw new HttpException("Informe valor confirmado pelo credor", 400);
				const next = applyLoanSimulation(book, body.simulation, payment, context.reference);
				if (payment.accountId && payment.accountAmount !== null && payment.accountCurrency)
					attachTransactionToLatestReceipt(
						next,
						await createLoanPaymentTransaction({
							accountId: payment.accountId,
							amount: payment.accountAmount,
							currency: payment.accountCurrency,
							date: body.simulation.input.date,
							hidden: true,
							lender: await lenderName(userId, params.id),
							userId,
						}),
					);
				await saveLoanBook(userId, next);
				return next;
			});
		},
		{
			body: t.Object({ booking: LoanBookingDTO, simulation: LoanSimulationReturn }),
			params: Params,
			response: LoanContractBookDTO,
		},
	)
	.post(
		"/:id/receipts",
		async ({ params, body, request }) => {
			const userId = await requireEditableOwner("Loan", params.id, await requireUserId(request));
			return withRawTransaction(async () => {
				const book = await loadLoanBook(userId, params.id, true);
				const payment = await booking(
					userId,
					activeLoanVersion(book).terms.currency,
					body.amount,
					body.date,
					body.booking,
				);
				const next = recordLoanPayment(book, {
					...payment,
					amount: body.amount,
					date: body.date,
					expectedRevision: body.expectedRevision,
					installmentIds: body.installmentIds,
				});
				if (payment.accountId && payment.accountAmount !== null && payment.accountCurrency)
					attachTransactionToLatestReceipt(
						next,
						await createLoanPaymentTransaction({
							accountId: payment.accountId,
							amount: payment.accountAmount,
							currency: payment.accountCurrency,
							date: body.date,
							hidden: true,
							lender: await lenderName(userId, params.id),
							userId,
						}),
					);
				await saveLoanBook(userId, next);
				return next;
			});
		},
		{
			body: t.Object({
				amount: t.Number({ exclusiveMinimum: 0 }),
				booking: LoanBookingDTO,
				date: t.String(),
				expectedRevision: t.Integer(),
				installmentIds: t.Optional(t.Array(t.String())),
			}),
			params: Params,
			response: LoanContractBookDTO,
		},
	)
	.post(
		"/:id/associate-transaction",
		async ({ params, body, request }) => {
			const userId = await requireUserId(request);
			return withRawTransaction(() =>
				associateTransactionWithLoan(userId, params.id, body.transactionId, body.expectedRevision),
			);
		},
		{
			body: t.Object({
				expectedRevision: t.Integer(),
				transactionId: t.String({ maxLength: 36, minLength: 1 }),
			}),
			params: Params,
			response: LoanContractBookDTO,
		},
	)
	.post(
		"/:id/reverse",
		async ({ params, body, request }) => {
			const userId = await requireEditableOwner("Loan", params.id, await requireUserId(request));
			return withRawTransaction(async () => {
				const book = await loadLoanBook(userId, params.id, true);
				const next = reverseLoanReceipt(
					book,
					body.receiptId,
					body.id,
					body.date,
					body.expectedRevision,
				);
				const original = book.receipts.find(row => row.id === body.receiptId);
				await saveLoanBook(userId, next);
				// Deleting last lets the FK fall back both rows of the pair to the account, netting zero.
				if (original?.transactionId)
					await deleteLoanPaymentTransaction(userId, original.transactionId);
				return next;
			});
		},
		{
			body: t.Object({
				date: t.String(),
				expectedRevision: t.Integer(),
				id: t.String({ maxLength: 36 }),
				receiptId: t.String(),
			}),
			params: Params,
			response: LoanContractBookDTO,
		},
	)
	.delete(
		"/:id",
		async ({ params, request }) => {
			const userId = await requireEditableOwner("Loan", params.id, await requireUserId(request));
			return withRawTransaction(() => deleteLoan(userId, params.id));
		},
		{
			params: Params,
			response: t.Object({ deleted: t.Array(t.String()) }),
		},
	);
