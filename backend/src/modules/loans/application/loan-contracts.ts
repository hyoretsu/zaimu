import {
	activeLoanVersion,
	createLoanContract,
	type LoanContractBook,
	loanContractCost,
	type LoanContractTerms,
	type LoanReference,
} from "@zaimu/finance/loan-contract";
import { legacyLoanBook, loanBookPaymentRows } from "@zaimu/finance/loan-legacy";
import { visibleInstitution } from "~/modules/accounts/application/universal-institutions";
import type { ViewContext } from "~/modules/auth/view-context";
import { assertSupportedCurrency } from "~/modules/currencies/application/currency-defaults";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import { loanScopeSql } from "~/modules/sharing/application/shared-scope";
import { replaceEntityTags, tagEntityType } from "~/modules/tags/application/tag-assignments";
import { HttpException } from "~/shared/errors";
import { db, executeStatement, nullableNumeric, queryRaw, queryRows } from "~/shared/infra/sql";
import { syncLoanDebtEvent } from "./loan-debt";
import { assertLoanPurchaseInput, type LoanPurchaseInput, loanRewardSnapshot } from "./loan-purchase";

export { financialIndicatorContext as loanReferenceContext } from "~/modules/reference-rates/application/financial-indicators";
const loanColumns = [
	"id",
	"userId",
	"institutionId",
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
	"currency",
	"contractBook",
	"createdAt",
	"updatedAt",
] as const;
const loanPaymentColumns = [
	"id",
	"loanId",
	"installmentNumber",
	"dueDate",
	"principalPaid",
	"interestPaid",
	"totalPaid",
	"paidDate",
	"financialAccountId",
	"accountAmount",
	"accountCurrency",
	"isAdvanced",
	"advanceType",
	"currency",
	"createdAt",
	"updatedAt",
] as const;
type LoanRow = Awaited<ReturnType<typeof selectLoanRows>>[number];
type LoanPaymentRow = Awaited<ReturnType<typeof selectLoanPaymentRows>>[number];
const selectLoanRows = (userId: string, ids: string[]) =>
	queryRows(
		db.sql.public.Loan.select(...loanColumns)
			.where((fields, ops) =>
				ops.and(
					ids.length === 1 ? ops.eq(fields.id, ids[0]!) : ops.in(fields.id, ids),
					ops.eq(fields.userId, userId),
				),
			)
			.build(),
	);
const selectLoanPaymentRows = (loanIds: string[]) =>
	queryRows(
		db.sql.public.LoanPayment.select(...loanPaymentColumns)
			.where((fields, ops) =>
				loanIds.length === 1 ? ops.eq(fields.loanId, loanIds[0]!) : ops.in(fields.loanId, loanIds),
			)
			.orderBy("installmentNumber", { direction: "asc" })
			.build(),
	);
const loanBookFromRows = (row: LoanRow, payments: LoanPaymentRow[]): LoanContractBook => {
	if (row.contractBook) return JSON.parse(JSON.stringify(row.contractBook));
	const amortization = row.amortization;
	if (amortization !== "PRICE" && amortization !== "SAC")
		throw new HttpException("Sistema de amortização inválido", 500);
	const date = (value: unknown) =>
		value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
	return legacyLoanBook(
		{
			...row,
			amortization,
			firstDueDate: date(row.firstDueDate),
			interestRate: Number(row.interestRate),
			principalAmount: Number(row.principalAmount),
			startDate: date(row.startDate),
		},
		payments.map(payment => ({
			...payment,
			accountAmount: payment.accountAmount == null ? null : Number(payment.accountAmount),
			dueDate: date(payment.dueDate),
			interestPaid: Number(payment.interestPaid),
			paidDate: payment.paidDate ? date(payment.paidDate) : null,
			principalPaid: Number(payment.principalPaid),
			totalPaid: Number(payment.totalPaid),
		})),
	);
};
/** Owner of a loan visible in the view (own or shared); 404 when missing, revoked or outside the view. */
export async function visibleLoanOwner(view: ViewContext, id: string): Promise<string> {
	const params = { actor: "$1", owners: "$3" };
	const [row] = await queryRaw<{ ownerId: string }>(
		`SELECT loan."userId" AS "ownerId" FROM "Loan" loan WHERE loan."id"=$2 AND ${loanScopeSql(view, "loan", params)}`,
		[view.actorId, id, view.ownerIds],
	);
	if (!row) throw new HttpException("Empréstimo não encontrado", 404);
	return row.ownerId;
}
/** Read-only contract of a loan visible in the view. */
export async function loadViewLoanBook(view: ViewContext, id: string): Promise<LoanContractBook> {
	return loadLoanBook(await visibleLoanOwner(view, id), id);
}
export async function loadLoanBook(userId: string, id: string, lock = false): Promise<LoanContractBook> {
	if (lock)
		await queryRows(
			db.sql.public.Loan.select("id")
				.where((fields, ops) => ops.and(ops.eq(fields.id, id), ops.eq(fields.userId, userId)))
				.forUpdate()
				.build(),
		);
	const [row] = await selectLoanRows(userId, [id]);
	if (!row) throw new HttpException("Empréstimo não encontrado", 404);
	return loanBookFromRows(row, row.contractBook ? [] : await selectLoanPaymentRows([id]));
}
/**
 * Set-based equivalent of calling `loadLoanBook` for every id: one query for the contracts
 * plus one for the payments of the legacy (contract-less) loans, returned in `ids` order.
 */
export async function loadLoanBooks(userId: string, ids: string[]): Promise<LoanContractBook[]> {
	if (!ids.length) return [];
	const rows = new Map((await selectLoanRows(userId, ids)).map(row => [row.id, row]));
	const legacyIds = ids.filter(id => rows.has(id) && !rows.get(id)!.contractBook);
	const payments = new Map<string, LoanPaymentRow[]>();
	if (legacyIds.length)
		for (const payment of await selectLoanPaymentRows(legacyIds))
			payments.set(payment.loanId, [...(payments.get(payment.loanId) ?? []), payment]);
	return ids.map(id => {
		const row = rows.get(id);
		if (!row) throw new HttpException("Empréstimo não encontrado", 404);
		return loanBookFromRows(row, payments.get(id) ?? []);
	});
}
export async function saveLoanBook(userId: string, book: LoanContractBook): Promise<void> {
	const institution = book.institutionId ? await visibleInstitution(userId, book.institutionId) : null;
	const { terms } = activeLoanVersion(book);
	await assertSupportedCurrency(terms.currency);
	await executeStatement(
		db.sql.public.Loan.update({
			contractBook: JSON.parse(JSON.stringify(book)),
			institutionId: book.institutionId,
			...(institution ? { lender: institution.name } : {}),
			currency: terms.currency,
			totalInstallments: terms.totalInstallments,
			updatedAt: new Date(),
		})
			.where((fields, ops) => ops.and(ops.eq(fields.id, book.loanId), ops.eq(fields.userId, userId)))
			.build(),
	);
	await executeStatement(
		db.sql.public.LoanPayment.delete()
			.where((fields, ops) => ops.eq(fields.loanId, book.loanId))
			.build(),
	);
	const rows = loanBookPaymentRows(book);
	// A transaction deleted elsewhere falls back to the receipt debiting the account itself.
	const linked = [...new Set(rows.map(row => row.transactionId).filter((id): id is string => !!id))];
	const existing = new Set(
		linked.length
			? (
					await queryRaw<{ id: string }>(
						'SELECT "id" FROM "Transaction" WHERE "id"=ANY($1::text[])',
						[linked],
					)
				).map(row => row.id)
			: [],
	);
	if (rows.length)
		await executeStatement(
			db.sql.public.LoanPayment.insert(
				rows.map(row => ({
					accountAmount: nullableNumeric(row.accountAmount ?? null),
					accountCurrency: row.accountCurrency,
					currency: terms.currency,
					dueDate: row.dueDate,
					financialAccountId: row.financialAccountId,
					id: row.id,
					installmentNumber: row.installmentNumber,
					interestPaid: String(row.interestPaid),
					isAdvanced: row.isAdvanced,
					loanId: book.loanId,
					paidDate: row.paidDate ?? null,
					principalPaid: String(row.principalPaid),
					totalPaid: String(row.totalPaid),
					transactionId:
						row.transactionId && existing.has(row.transactionId) ? row.transactionId : null,
					updatedAt: new Date(),
				})),
			).build(),
		);
	await syncLoanDebtEvent(userId, book, (owner, id) => loadLoanBook(owner, id));
	for (const id of new Set(book.receipts.map(row => row.accountId).filter((id): id is string => !!id)))
		await enqueueAccountYieldRecalculation(
			id,
			new Date(`${terms.startDate}T12:00:00Z`),
			`loan:${book.loanId}:${book.revision}`,
		);
}
export async function insertLoanBook(
	userId: string,
	institutionId: string | null,
	terms: LoanContractTerms,
	description?: string,
	reference?: LoanReference,
	purchase?: LoanPurchaseInput & { tags?: readonly string[] },
): Promise<LoanContractBook> {
	// A store's own credit line has no financial institution: the store is the creditor.
	const institution = institutionId ? await visibleInstitution(userId, institutionId) : null;
	const lender = institution?.name ?? purchase?.storeName?.trim();
	if (!lender) throw new HttpException("Informe a instituição ou a loja do empréstimo", 400);
	await assertSupportedCurrency(terms.currency);
	const id = crypto.randomUUID();
	const book = createLoanContract(id, institutionId, terms, reference);
	if (purchase) assertLoanPurchaseInput(purchase);
	// Reward is fixed over the original total of the installments at contracting.
	const reward = purchase
		? await loanRewardSnapshot(purchase, userId, loanContractCost(book), terms.currency, terms.startDate)
		: {};
	const initial = activeLoanVersion(book).schedule[0]!;
	await executeStatement(
		db.sql.public.Loan.insert([
			{
				amortization: terms.amortization === "MANUAL" ? "PRICE" : terms.amortization,
				currency: terms.currency,
				description: description ?? null,
				dueDay: Number(terms.firstDueDate.slice(8)),
				firstDueDate: terms.firstDueDate,
				id,
				installmentAmount: String(initial.principal + initial.interest + initial.charges),
				institutionId,
				interestRate: String((terms.rate.fixedRate ?? 0) / 100),
				lender,
				principalAmount: String(terms.principalAmount),
				startDate: terms.startDate,
				storeName: purchase?.storeName?.trim() || null,
				time: purchase?.time ?? null,
				totalInstallments: terms.totalInstallments,
				updatedAt: new Date(),
				userId,
				...reward,
			},
		]).build(),
	);
	if (purchase?.tags?.length)
		await replaceEntityTags({
			entityIds: [id],
			entityType: tagEntityType.loan,
			tags: purchase.tags,
			userId,
		});
	await saveLoanBook(userId, book);
	return book;
}

export async function loanPaymentTotals(loanId: string) {
	const [totals] = await queryRaw<{ count: string; principal: string; interest: string }>(
		`SELECT COUNT(*) FILTER (WHERE "paidDate" IS NOT NULL) AS "count",
 COALESCE(SUM("principalPaid") FILTER (WHERE "paidDate" IS NULL), 0) AS "principal",
 COALESCE(SUM("interestPaid") FILTER (WHERE "paidDate" IS NULL), 0) AS "interest"
 FROM "public"."LoanPayment" WHERE "loanId" = $1`,
		[loanId],
	);
	return totals;
}
