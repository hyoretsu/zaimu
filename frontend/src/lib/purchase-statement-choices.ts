import { calendarCycles, type CardCalendar } from "@zaimu/finance/credit-card";
import { purchaseStatementDates } from "@zaimu/finance/credit-purchase";

/** Far enough that a purchase can be pushed to any realistic future statement. */
const FUTURE_MONTHS = 60;

export interface PurchaseStatementChoice {
	dueDate: string;
	statementDate: string;
}

export interface PurchaseStatementChoices {
	/** Statement the purchase date falls in when nothing is pinned. */
	automatic: string;
	choices: PurchaseStatementChoice[];
}

/**
 * Statements a purchase may land on: the automatic one, every following one and, for a purchase made on a closing
 * day, the statement closing that very day. One statement per month.
 */
export function purchaseStatementChoices(card: CardCalendar, date: string): PurchaseStatementChoices | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
	try {
		const natural = purchaseStatementDates(card, date);
		const end = new Date(`${natural.statementDate}T12:00:00Z`);
		end.setUTCMonth(end.getUTCMonth() + FUTURE_MONTHS);
		const cycles = [
			...calendarCycles(card, date, date),
			natural,
			...calendarCycles(card, natural.statementDate, end.toISOString().slice(0, 10)),
		].filter(cycle => cycle.statementDate >= date);
		const months = new Set<string>();
		const choices = cycles
			.toSorted((a, b) => a.statementDate.localeCompare(b.statementDate))
			.filter(cycle => {
				const month = cycle.statementDate.slice(0, 7);
				if (cycle.statementDate !== natural.statementDate && months.has(month)) return false;
				months.add(month);
				return true;
			})
			.filter(
				(cycle, index, all) =>
					all.findIndex(item => item.statementDate === cycle.statementDate) === index,
			);
		const start = choices.findIndex(choice => choice.statementDate === natural.statementDate);
		const closingDay = choices.find(choice => choice.statementDate === date);
		const kept = [
			...(closingDay && closingDay.statementDate !== natural.statementDate ? [closingDay] : []),
			...choices.slice(start),
		];
		return { automatic: natural.statementDate, choices: kept };
	} catch {
		return null;
	}
}

/** `null` means automatic; a stale pick that is no longer reachable falls back to automatic. */
export function resolvePurchaseStatement(
	options: PurchaseStatementChoices | null,
	statementDate: string | null,
) {
	if (!options || !statementDate || statementDate === options.automatic) return null;
	return options.choices.some(choice => choice.statementDate === statementDate) ? statementDate : null;
}
