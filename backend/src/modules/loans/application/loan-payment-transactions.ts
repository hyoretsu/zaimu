import type { LoanContractBook } from "@zaimu/finance/loan-contract";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import { db, executeStatement, queryRaw } from "~/shared/infra/sql";
import { loadLoanBook, saveLoanBook } from "./loan-contracts";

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

/**
 * Payroll deductions stay bound to the salary transaction that triggered them: when that
 * transaction moves to another day, the payment receipt and its expense move with it.
 */
export async function followSourceTransactionDate(userId: string, sourceTransactionId: string, date: string) {
	const loans = await queryRaw<{ id: string }>(
		`SELECT "id" FROM "Loan" WHERE "userId"=$1 AND "contractBook" IS NOT NULL AND "contractBook"::jsonb @> $2::jsonb`,
		[userId, JSON.stringify({ receipts: [{ sourceTransactionId }] })],
	);
	for (const { id } of loans) {
		const book = await loadLoanBook(userId, id, true);
		const reversed = new Set(
			book.receipts.filter(row => row.kind === "REVERSAL").map(row => row.reversesId),
		);
		let changed = false;
		for (const receipt of book.receipts) {
			if (
				receipt.sourceTransactionId !== sourceTransactionId ||
				receipt.kind === "REVERSAL" ||
				reversed.has(receipt.id) ||
				receipt.date === date
			)
				continue;
			const index = book.versions.findIndex(
				version => version.receiptId === receipt.id && version.reason !== "REVERSAL",
			);
			const previous = book.versions[index - 1];
			if (index < 0 || (previous && date < previous.effectiveDate)) continue;
			const from = receipt.date < date ? receipt.date : date;
			receipt.date = date;
			book.versions[index]!.effectiveDate = date;
			if (receipt.transactionId)
				await queryRaw(
					'UPDATE "Transaction" SET "date"=$1::date,"updatedAt"=now() WHERE "id"=$2 AND "userId"=$3',
					[date, receipt.transactionId, userId],
				);
			if (receipt.accountId)
				await enqueueAccountYieldRecalculation(
					receipt.accountId,
					new Date(`${from}T12:00:00`),
					`loan-follow:${receipt.id}:${date}`,
				);
			changed = true;
		}
		if (changed) await saveLoanBook(userId, book);
	}
}
