import { activeLoanVersion, recordLoanPayment } from "@zaimu/finance/loan-contract";
import { roundMoney } from "@zaimu/finance/money";
import { getCurrencyRate } from "~/modules/currencies/infra/currency-exchange";
import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";
import { loadLoanBook, saveLoanBook } from "./loan-contracts";

/**
 * Registers an existing account expense as a payment/advance of the loan. The expense stays the
 * cash movement (balances read it); the receipt only allocates it to the oldest pending installments.
 */
export async function associateTransactionWithLoan(
	userId: string,
	loanId: string,
	transactionId: string,
	expectedRevision: number,
) {
	const [transaction] = await queryRaw<{
		amount: string;
		bookingCurrency: string;
		date: string;
		originFinancialAccountId: string | null;
		type: string;
	}>(
		'SELECT "amount"::text,"bookingCurrency","date"::text,"originFinancialAccountId","type"::text FROM "Transaction" WHERE "id"=$1 AND "userId"=$2 FOR UPDATE',
		[transactionId, userId],
	);
	if (!transaction) throw new HttpException("Lançamento não encontrado", 404);
	if (transaction.type !== "EXPENSE" || !transaction.originFinancialAccountId)
		throw new HttpException("Associe uma saída de conta ao empréstimo", 400);
	const [linked] = await queryRaw(`SELECT 1 FROM "LoanPayment" WHERE "transactionId"=$1 LIMIT 1`, [
		transactionId,
	]);
	if (linked) throw new HttpException("Lançamento já associado a um empréstimo", 409);
	const book = await loadLoanBook(userId, loanId, true);
	const loanCurrency = activeLoanVersion(book).terms.currency;
	const debited = Number(transaction.amount);
	const date = transaction.date.slice(0, 10);
	const amount =
		transaction.bookingCurrency === loanCurrency
			? roundMoney(debited, loanCurrency)
			: roundMoney(
					debited *
						(await getCurrencyRate(new Date(date), transaction.bookingCurrency, loanCurrency)),
					loanCurrency,
				);
	let next: ReturnType<typeof recordLoanPayment>;
	try {
		next = recordLoanPayment(book, {
			accountAmount: roundMoney(debited, transaction.bookingCurrency),
			accountCurrency: transaction.bookingCurrency,
			accountId: transaction.originFinancialAccountId,
			amount,
			date,
			expectedRevision,
			id: crypto.randomUUID(),
		});
	} catch (error) {
		throw new HttpException((error as Error).message, 400);
	}
	next.receipts.at(-1)!.transactionId = transactionId;
	await saveLoanBook(userId, next);
	return next;
}
