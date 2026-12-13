import { setBookStatementAmount, synchronizeImportedStatementDates } from "@zaimu/finance/credit-book";
import { mutateCreditBook } from "~/modules/creditCards/application/normalized-credit-book";
import type { RemoteBill } from "../domain/remote";

/**
 * Bank bills carry the amount actually charged: store it as each invoice's total instead of the purchase sum.
 * Resolves whether any invoice changed.
 */
export async function applyBillTotals(userId: string, creditCardId: string, bills: RemoteBill[]) {
	const known = bills.filter(bill => bill.closingDate && bill.totalAmount !== undefined) as (RemoteBill & {
		closingDate: string;
		totalAmount: number;
	})[];
	if (!known.length) return false;
	return mutateCreditBook(userId, creditCardId, book => {
		const before = JSON.stringify(book.statements);
		for (const bill of known) {
			const statement = synchronizeImportedStatementDates(book, {
				dueDate: bill.dueDate.slice(0, 10),
				statementDate: bill.closingDate.slice(0, 10),
			});
			setBookStatementAmount(book, statement.id, bill.totalAmount);
		}
		return JSON.stringify(book.statements) !== before;
	});
}
