import { type CreditBook, replayCreditBook } from "./credit-book";
import { currentDateKey, toCents } from "./credit-card";
import { currencyScale } from "./money";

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
		if (open) return [];
		const currency = book.card.currency ?? "BRL";
		// A scheduled payment only covers part of the balance: the uncovered rest is still suggested.
		const remainingCents =
			toCents(statement.balanceAmount, currency) - toCents(statement.scheduledPaymentAmount, currency);
		if (remainingCents <= 0) return [];
		const remaining = remainingCents / currencyScale(currency);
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
