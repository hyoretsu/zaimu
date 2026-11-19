import { type CreditBook, replayCreditBook } from "./credit-book";
import { currentDateKey } from "./credit-card";

/**
 * Carried debt belongs to the receiving cycle; suggest it only after that cycle closes.
 * With an inclusive closing date the closing day still accepts purchases, so the statement
 * only closes once that day has passed.
 */
export function pendingStatementPayments(book: CreditBook, today = currentDateKey()) {
	const statements = replayCreditBook(book, today).statements;
	const inclusive = Boolean(book.card.statementClosingInclusive);
	return statements.flatMap(statement => {
		const open = inclusive ? statement.statementDate >= today : statement.statementDate > today;
		if (open || statement.scheduledPaymentAmount > 0) return [];
		const remaining = Math.max(0, statement.balanceAmount);
		if (!remaining) return [];
		return [
			{
				amount: remaining,
				creditCardId: book.card.id,
				currency: book.card.currency ?? "BRL",
				dueDate: statement.dueDate,
				statementDate: statement.statementDate,
				statementId: statement.id,
			},
		];
	});
}

export type InvoicePaymentTiming = "CLOSING_DATE" | "DUE_DATE";

export function suggestedInvoicePaymentDate(
	statement: { statementDate: string; dueDate: string },
	timing: InvoicePaymentTiming = "DUE_DATE",
	today = currentDateKey(),
) {
	const preferred = timing === "CLOSING_DATE" ? statement.statementDate : statement.dueDate;
	// Date keys are ISO strings, so lexicographic order is chronological.
	return preferred.localeCompare(today) > 0 ? preferred : today;
}
