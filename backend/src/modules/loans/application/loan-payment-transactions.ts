import type { LoanContractBook } from "@zaimu/finance/loan-contract";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import { db, executeStatement, queryRaw } from "~/shared/infra/sql";

interface PaymentTransactionInput {
	userId: string;
	accountId: string;
	/** Debited amount, in the account's currency. */
	amount: number;
	currency: string;
	date: string;
	lender: string;
	hidden: boolean;
}

/** Cash movement of a loan payment: an EXPENSE, hidden from the transaction list by default. */
export async function createLoanPaymentTransaction(input: PaymentTransactionInput) {
	const id = crypto.randomUUID();
	await executeStatement(
		db.sql.public.Transaction.insert([
			{
				amount: String(input.amount),
				bookingCurrency: input.currency,
				currency: input.currency,
				date: input.date,
				description: `Pagamento de empréstimo - ${input.lender}`,
				id,
				isHidden: input.hidden,
				originFinancialAccountId: input.accountId,
				type: "EXPENSE",
				updatedAt: new Date(),
				userId: input.userId,
			},
		]).build(),
	);
	await enqueueAccountYieldRecalculation(
		input.accountId,
		new Date(`${input.date}T12:00:00`),
		`transaction:${id}`,
	);
	return id;
}

/** The newest receipt is the one just produced by a payment/advance operation. */
export function attachTransactionToLatestReceipt(book: LoanContractBook, transactionId: string) {
	const receipt = book.receipts.at(-1);
	if (receipt) receipt.transactionId = transactionId;
}

export async function deleteLoanPaymentTransaction(userId: string, transactionId: string) {
	const [row] = await queryRaw<{ originFinancialAccountId: string | null; date: Date }>(
		'DELETE FROM "Transaction" WHERE "id"=$1 AND "userId"=$2 RETURNING "originFinancialAccountId","date"',
		[transactionId, userId],
	);
	if (row?.originFinancialAccountId)
		await enqueueAccountYieldRecalculation(
			row.originFinancialAccountId,
			new Date(row.date),
			`transaction:${transactionId}`,
		);
}
