import { setBookStatementAmount } from "@zaimu/finance/credit-book";
import { mutateCreditBook } from "~/modules/creditCards/application/normalized-credit-book";
import { userFinancialDate } from "~/shared/application/financial-date";
import { closedBillTotals } from "../domain/closed-bill-totals";
import type { RemoteBill } from "../domain/remote";

/** Records the bank's total on each closed statement; returns whether any statement changed. */
export async function applyClosedBillTotals(userId: string, creditCardId: string, bills: RemoteBill[]) {
	const totals = closedBillTotals(bills, await userFinancialDate(userId));
	if (!totals.length) return false;
	return mutateCreditBook(userId, creditCardId, book => {
		let changed = false;
		for (const total of totals) {
			const statement = book.statements.find(
				item => !item.isForecast && item.statementDate === total.statementDate,
			);
			if (statement?.manualTotalAmount === total.amount) continue;
			setBookStatementAmount(book, statement?.id ?? "", total.amount, {
				dueDate: total.dueDate,
				statementDate: total.statementDate,
			});
			changed = true;
		}
		return changed;
	});
}
