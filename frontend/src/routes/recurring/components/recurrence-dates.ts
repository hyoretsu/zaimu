import { isBefore, parseISO, startOfDay } from "date-fns";

export function isRecurrenceEnded(endDate?: string | null, today = new Date()): boolean {
	if (!endDate) return false;

	return isBefore(startOfDay(parseISO(endDate)), startOfDay(today));
}

/** Month/year recurrences carry their day in `dayOfMonth`, so the start date is anchored to the 1st. */
export function normalizeRecurrenceStartDate(unit: string, startDate: string): string {
	if (!startDate || (unit !== "MONTH" && unit !== "YEAR")) return startDate;

	return `${startDate.slice(0, 8)}01`;
}
