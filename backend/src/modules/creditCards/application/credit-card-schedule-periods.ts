import { calendarCycles, type CardCalendarPeriod, statementDueDate } from "@zaimu/finance/credit-card";
import { purchaseStatementDates } from "@zaimu/finance/credit-purchase";

interface Calendar {
	calendarHistory?: CardCalendarPeriod[] | null;
	createdAt: Date;
	dueDay: number;
	statementClosingInclusive?: boolean;
	statementDay: number;
	workingDueDate?: boolean;
}
const key = (date: Date) => date.toISOString().slice(0, 10);

export function getStatementDates(card: Omit<Calendar, "createdAt">, purchaseDate: Date) {
	const dates = purchaseStatementDates(card, key(purchaseDate));
	return {
		dueDate: new Date(`${dates.dueDate}T12:00:00Z`),
		statementDate: new Date(`${dates.statementDate}T12:00:00Z`),
	};
}

/** Registered closings cover their month, even when the bank changed the nominal day. */
export function missingMonthlyStatements(card: Calendar, statements: Date[], asOf: Date) {
	if (card.calendarHistory?.length) {
		// A real statement covers its month even when the bank closed on another day than the calendar.
		const existing = new Set(statements.map(statement => key(statement).slice(0, 7)));
		const through = new Date(asOf);
		through.setUTCMonth(through.getUTCMonth() + 1);
		return calendarCycles(card, key(card.createdAt), key(through)).filter(
			item => item.statementDate <= key(asOf) && !existing.has(item.statementDate.slice(0, 7)),
		);
	}
	const existing = new Set(statements.map(statement => key(statement).slice(0, 7)));
	const first = statements.length
		? [...existing].sort()[0]!
		: key(getStatementDates(card, card.createdAt).statementDate);
	const last = getStatementDates(card, asOf).statementDate;
	const month = new Date(`${first.slice(0, 7)}-01T12:00:00Z`);
	const lastMonth = Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), 1, 12);
	const missing: Array<{ dueDate: string; statementDate: string }> = [];
	while (month.valueOf() <= lastMonth) {
		const lastDay = new Date(
			Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0, 12),
		).getUTCDate();
		const closing = new Date(
			Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), Math.min(card.statementDay, lastDay), 12),
		);
		if (!existing.has(key(closing).slice(0, 7)))
			missing.push({ dueDate: statementDueDate(card, closing), statementDate: key(closing) });
		month.setUTCMonth(month.getUTCMonth() + 1);
	}
	return missing;
}
