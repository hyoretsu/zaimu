import { calendarCycles, type CardCalendar } from "@zaimu/finance/credit-card";
import { purchaseStatementDates } from "@zaimu/finance/credit-purchase";

export interface PurchaseStatementChoice {
	dueDate: string;
	statementDate: string;
}

/** Statements a purchase may land on: the one its date falls in (automatic) and the next two. */
export function purchaseStatementChoices(card: CardCalendar, date: string): PurchaseStatementChoice[] {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
	try {
		const natural = purchaseStatementDates(card, date);
		const end = new Date(`${natural.statementDate}T12:00:00Z`);
		end.setUTCMonth(end.getUTCMonth() + 3);
		const next = calendarCycles(card, natural.statementDate, end.toISOString().slice(0, 10))
			.filter(cycle => cycle.statementDate > natural.statementDate)
			.toSorted((a, b) => a.statementDate.localeCompare(b.statementDate))
			.slice(0, 2);
		return [natural, ...next];
	} catch {
		return [];
	}
}

/** `null` means automatic; a stale pick that is no longer reachable falls back to automatic. */
export function resolvePurchaseStatement(choices: PurchaseStatementChoice[], statementDate: string | null) {
	if (!statementDate || statementDate === choices[0]?.statementDate) return null;
	return choices.some(choice => choice.statementDate === statementDate) ? statementDate : null;
}
