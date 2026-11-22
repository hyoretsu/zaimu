import type { CardCalendarPeriod } from "@zaimu/finance/credit-card";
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
