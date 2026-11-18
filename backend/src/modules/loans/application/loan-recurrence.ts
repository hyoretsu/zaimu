import { loanAccountAmounts } from "@zaimu/finance/loan";
import {
	activeLoanVersion,
	loanInstallmentLateCharges,
	outstandingLoanSchedule,
	recordLoanPayment,
} from "@zaimu/finance/loan-contract";
import { roundMoney } from "@zaimu/finance/money";
import { resolveAccountAsset } from "~/modules/accounts/application/account-assets";
import { getCurrencyRate } from "~/modules/currencies/infra/currency-exchange";
import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";
import { loadLoanBook, saveLoanBook } from "./loan-contracts";
import { attachTransactionToLatestReceipt, createLoanPaymentTransaction } from "./loan-payment-transactions";

/** Payroll-deducted loans (consignado) hang off the INCOME recurrence that receives the salary. */
export async function setLoanRecurrence(userId: string, loanId: string, recurrenceId: string | null) {
	if (recurrenceId) {
		const [recurrence] = await queryRaw<{
			movement: string;
			destinationFinancialAccountId: string | null;
		}>(
			'SELECT "movement","destinationFinancialAccountId" FROM "Recurrence" WHERE "id"=$1 AND "userId"=$2',
			[recurrenceId, userId],
		);
		if (!recurrence) throw new HttpException("Recorrência não encontrada", 404);
		if (recurrence.movement !== "INCOME" || !recurrence.destinationFinancialAccountId)
			throw new HttpException("Selecione uma recorrência de entrada com conta de destino", 400);
	}
	const updated = await queryRaw(
		'UPDATE "Loan" SET "recurrenceId"=$1,"updatedAt"=now() WHERE "id"=$2 AND "userId"=$3 RETURNING "id"',
		[recurrenceId, loanId, userId],
	);
	if (!updated.length) throw new HttpException("Empréstimo não encontrado", 404);
}

/** Deterministic receipt id (<= 36 chars): reprocessing the same occurrence never pays twice. */
const occurrenceReceiptId = (recurrenceId: string, date: string, loanId: string) =>
	`rc${new Bun.CryptoHasher("sha256").update(`${recurrenceId}|${date}|${loanId}`).digest("hex").slice(0, 32)}`;

interface LinkedLoan {
	id: string;
	lender: string;
}
type PaymentAccount = Awaited<ReturnType<typeof resolveAccountAsset>>;

/** Pays the loan's next installment for one salary occurrence; false when nothing was payable. */
export async function payLoanOnOccurrence(input: {
	userId: string;
	loan: LinkedLoan;
	recurrenceId: string;
	accountId: string;
	account: PaymentAccount;
	/** Scheduled date: the stable identity of the occurrence. */
	occurrenceDate: string;
	/** Actual date of the salary transaction; the payment lands on it. */
	date: string;
	sourceTransactionId: string | null;
}) {
	const { userId, loan, recurrenceId, accountId, account, date, sourceTransactionId } = input;
	const book = await loadLoanBook(userId, loan.id, true);
	const receiptId = occurrenceReceiptId(recurrenceId, input.occurrenceDate, loan.id);
	const { terms, effectiveDate } = activeLoanVersion(book);
	const next = outstandingLoanSchedule(book)[0];
	const reversed = new Set(book.receipts.filter(r => r.kind === "REVERSAL").map(r => r.reversesId));
	if (
		!next ||
		book.successorLoanId ||
		date < effectiveDate ||
		book.receipts.some(
			r =>
				r.id === receiptId ||
				(sourceTransactionId &&
					r.sourceTransactionId === sourceTransactionId &&
					r.kind !== "REVERSAL" &&
					!reversed.has(r.id)),
		)
	)
		return false;
	const amount = roundMoney(
		next.principal + next.interest + next.charges + loanInstallmentLateCharges(book, next, date),
		terms.currency,
	);
	if (amount <= 0) return false;
	const [accountAmount] = await loanAccountAmounts(
		[amount],
		terms.currency,
		account.assetCode,
		undefined,
		(from, to) => getCurrencyRate(new Date(date), from, to),
	);
	const payment = recordLoanPayment(book, {
		accountAmount: accountAmount ?? null,
		accountCurrency: account.assetCode,
		accountId,
		amount,
		date,
		expectedRevision: book.revision,
		id: receiptId,
		installmentIds: [next.id],
	});
	attachTransactionToLatestReceipt(
		payment,
		await createLoanPaymentTransaction({
			accountId,
			amount: accountAmount ?? amount,
			currency: account.assetCode,
			date,
			hidden: true,
			lender: loan.lender ?? "Empréstimo",
			userId,
		}),
	);
	payment.receipts.at(-1)!.sourceTransactionId = sourceTransactionId;
	await saveLoanBook(userId, payment);
	return true;
}

/**
 * Pays the next outstanding installment of every loan linked to the recurrence, debiting the
 * account that receives the income through a hidden EXPENSE transaction (the receipt references it,
 * so balances are not debited twice). Runs for materialization, replays and associated transactions.
 */
export async function payLinkedLoans(
	userId: string,
	recurrenceId: string,
	accountId: string,
	date: string,
	sourceTransactionId: string,
	occurrenceDate = date,
) {
	const loans = await queryRaw<LinkedLoan & Record<string, unknown>>(
		'SELECT "id","lender" FROM "Loan" WHERE "recurrenceId"=$1 AND "userId"=$2 ORDER BY "startDate","id"',
		[recurrenceId, userId],
	);
	if (!loans.length) return 0;
	const account = await resolveAccountAsset(accountId, undefined, { fiatOnly: true, userId });
	let paid = 0;
	for (const loan of loans)
		if (
			await payLoanOnOccurrence({
				account,
				accountId,
				date,
				loan,
				occurrenceDate,
				recurrenceId,
				sourceTransactionId,
				userId,
			})
		)
			paid++;
	return paid;
}
