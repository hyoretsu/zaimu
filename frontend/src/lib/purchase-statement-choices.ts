import { calendarCycles, type CardCalendar } from "@zaimu/finance/credit-card";
import { purchaseStatementDates, statementIncludesDate } from "@zaimu/finance/credit-purchase";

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
 * day, the statement closing that very day. One statement per month. Real (imported or registered) statements
 * win over the card calendar, as they do when the ledger assigns installments.
 */
export function purchaseStatementChoices(
	card: CardCalendar,
	date: string,
	statements: PurchaseStatementChoice[] = [],
): PurchaseStatementChoices | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
	try {
		const end = new Date(`${date}T12:00:00Z`);
		end.setUTCMonth(end.getUTCMonth() + FUTURE_MONTHS);
		const real = statements.filter(item => item.statementDate >= date);
		const realMonths = new Set(real.map(item => item.statementDate.slice(0, 7)));
		const byDate = new Map<string, PurchaseStatementChoice>();
		for (const item of [
			...calendarCycles(card, date, end.toISOString().slice(0, 10)).filter(
				cycle => !realMonths.has(cycle.statementDate.slice(0, 7)),
			),
			...real,
		])
			byDate.set(item.statementDate, { dueDate: item.dueDate, statementDate: item.statementDate });
		const candidates = [...byDate.values()].toSorted((a, b) =>
			a.statementDate.localeCompare(b.statementDate),
		);
		const natural =
			candidates.find(item => statementIncludesDate(card, item.statementDate, date)) ??
			purchaseStatementDates(card, date);
		const naturalMonth = natural.statementDate.slice(0, 7);
		const months = new Set([naturalMonth]);
		const following = candidates.filter(item => {
			if (item.statementDate <= natural.statementDate) return false;
			const month = item.statementDate.slice(0, 7);
			if (months.has(month)) return false;
			months.add(month);
			return true;
		});
		const closingDay = candidates.find(
			item => item.statementDate === date && item.statementDate.slice(0, 7) !== naturalMonth,
		);
		return {
			automatic: natural.statementDate,
			choices: [...(closingDay ? [closingDay] : []), natural, ...following],
		};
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
