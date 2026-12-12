import { recurrenceDates } from "@zaimu/finance/recurrence";
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import type { RecurringListItemData } from "./types";

export type RecurringGroupId = "attention" | "later" | "month" | "week";

export interface RecurringGroup {
	id: RecurringGroupId;
	items: RecurringListItemData[];
}

const groupOrder: RecurringGroupId[] = ["attention", "week", "month", "later"];
const noNextDate = "9999-12-31";

/** First scheduled date on or after `today`; undefined when the schedule is incomplete or already over. */
export function nextOccurrence(item: RecurringListItemData, today: string): string | undefined {
	if (!item.recurrence || item.recurrence.needsConfiguration) return undefined;
	try {
		return recurrenceDates(item.recurrence, today, noNextDate, 1)[0];
	} catch {
		return undefined;
	}
}

/** Lowercase text without accents, so "ônibus" matches "onibus". */
export function normalizeRecurringSearch(value: string) {
	return value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase()
		.trim();
}

/** Keeps the recurrences whose name, accounts, store or tags contain the search text. */
export function filterRecurringItems(items: RecurringListItemData[], search: string) {
	const query = normalizeRecurringSearch(search);
	if (!query) return items;
	return items.filter(item =>
		[item.title, item.accountName, item.destinationName, item.storeName, ...(item.tags ?? [])].some(
			value => value && normalizeRecurringSearch(value).includes(query),
		),
	);
}

/**
 * Splits the active recurrences by urgency: incomplete ones first, then the next 7 days, the rest of the
 * month and later. Each group is ordered by its next date, then by name.
 */
export function groupRecurringItems(
	items: RecurringListItemData[],
	today: string,
	monthEnd: string,
): RecurringGroup[] {
	const weekEnd = format(addDays(parseISO(today), 7), "yyyy-MM-dd");
	const groups = new Map<RecurringGroupId, { item: RecurringListItemData; next: string }[]>();
	for (const item of items) {
		const next = nextOccurrence(item, today);
		const id: RecurringGroupId = item.recurrence?.needsConfiguration
			? "attention"
			: !next
				? "later"
				: next <= weekEnd
					? "week"
					: next <= monthEnd
						? "month"
						: "later";
		groups.set(id, [...(groups.get(id) ?? []), { item, next: next ?? noNextDate }]);
	}
	return groupOrder.flatMap(id => {
		const entries = groups.get(id);
		if (!entries) return [];
		return [
			{
				id,
				items: entries
					.toSorted(
						(left, right) =>
							left.next.localeCompare(right.next) ||
							left.item.title.localeCompare(right.item.title, "pt-BR"),
					)
					.map(entry => entry.item),
			},
		];
	});
}

/** "Hoje", "Amanhã" or a short weekday date such as "seg, 15 dez". */
export function formatNextOccurrence(date: string, today: string) {
	const days = differenceInCalendarDays(parseISO(date), parseISO(today));
	if (days === 0) return "Hoje";
	if (days === 1) return "Amanhã";
	const parsed = parseISO(date);
	const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "short" }).format(parsed).replace(".", "");
	const dayMonth = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" })
		.format(parsed)
		.replaceAll(".", "")
		.replace(" de ", " ");
	const sameYear = date.slice(0, 4) === today.slice(0, 4);
	return `${weekday}, ${dayMonth}${sameYear ? "" : ` ${date.slice(0, 4)}`}`;
}

/** Whether the next date falls within the coming week, highlighted in the row. */
export function isNextOccurrenceSoon(date: string, today: string) {
	return differenceInCalendarDays(parseISO(date), parseISO(today)) <= 7;
}
