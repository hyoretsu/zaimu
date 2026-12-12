import { recurrenceDates } from "@zaimu/finance/recurrence";
import { formatLocalDate, getLocalDateKey } from "@/lib/date";
import type { Recurrence } from "@/lib/recurrence";
import { scheduleLabel, type UnifiedRecurringDraft } from "./unified-types";

export function getWeekdayLabel(dayOfWeek: number): string {
	return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long" }).format(
		new Date(Date.UTC(2026, 8, 20 + dayOfWeek)),
	);
}

export function getRecurrenceScheduleSummary(
	unit: Recurrence["unit"],
	startDate: string,
	day: number | null,
	dayOfWeek?: number | null,
): string {
	switch (unit) {
		case "DAY":
			return "";
		case "MONTH":
			return day ? `dia ${day}` : "";
		case "WEEK":
			return dayOfWeek === null || dayOfWeek === undefined
				? formatLocalDate(startDate, { weekday: "long" })
				: getWeekdayLabel(dayOfWeek);
		case "YEAR":
			return formatLocalDate(
				recurrenceDates(
					{ dayOfMonth: day, interval: 1, startDate, unit },
					`${startDate.slice(0, 7)}-01`,
					"9999-12-31",
					1,
				)[0]!,
				{ day: "2-digit", month: "2-digit" },
			);
	}
}

export function formatRecurrenceStartDate(unit: Recurrence["unit"], startDate: string): string {
	const formatted = formatLocalDate(
		startDate,
		unit === "YEAR"
			? { year: "numeric" }
			: unit === "MONTH"
				? { month: "numeric", year: "numeric" }
				: undefined,
	);
	return unit === "MONTH" ? formatted.replace(/^0/, "") : formatted;
}

/** Cadence line and the next three dates of the schedule being edited; empty while it is incomplete. */
export function recurrenceDraftPreview(draft: UnifiedRecurringDraft, today = getLocalDateKey()) {
	const interval = Number(draft.interval);
	const dayOfMonth = Number(draft.dayOfMonth);
	const monthly = draft.unit === "MONTH" || draft.unit === "YEAR";
	const dayOfWeek = draft.unit === "WEEK" && draft.dayOfWeek !== "default" ? Number(draft.dayOfWeek) : null;
	if (!draft.startDate || !Number.isInteger(interval) || interval < 1) return undefined;
	if (monthly && (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31)) return undefined;
	const summary = getRecurrenceScheduleSummary(
		draft.unit,
		draft.startDate,
		monthly ? dayOfMonth : null,
		dayOfWeek,
	);
	let dates: string[] = [];
	try {
		dates = recurrenceDates(
			{
				dayOfMonth: monthly ? dayOfMonth : null,
				dayOfWeek,
				endDate: draft.endDate || null,
				interval,
				startDate: draft.startDate,
				unit: draft.unit,
			},
			// Never yields dates before the start date, so today is enough as the lower bound.
			today,
			"9999-12-31",
			3,
		);
	} catch {
		return undefined;
	}
	return {
		cadence: [scheduleLabel(draft.unit, interval), summary].filter(Boolean).join(" · "),
		dates: dates.map(date => formatLocalDate(date)),
	};
}
