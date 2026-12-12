import { expect, test } from "bun:test";
import { getRecurrenceScheduleSummary, recurrenceDraftPreview } from "./recurrence-schedule";
import type { UnifiedRecurringDraft } from "./unified-types";

test("annual summary uses selected day instead of start day", () => {
	expect(getRecurrenceScheduleSummary("YEAR", "2027-03-01", 30)).toBe("30/03");
	expect(getRecurrenceScheduleSummary("YEAR", "2027-02-01", 31)).toBe("28/02");
	expect(getRecurrenceScheduleSummary("YEAR", "2028-02-01", 31)).toBe("29/02");
	expect(getRecurrenceScheduleSummary("YEAR", "2027-03-01", null)).toBe("01/03");
});

const draft = (overrides: Partial<UnifiedRecurringDraft> = {}) =>
	({
		dayOfMonth: "12",
		dayOfWeek: "default",
		endDate: "",
		interval: "1",
		startDate: "2026-01-01",
		unit: "MONTH",
		...overrides,
	}) as UnifiedRecurringDraft;

test("draft preview lists the next three dates from today", () => {
	expect(recurrenceDraftPreview(draft(), "2026-12-12")).toEqual({
		cadence: "A cada 1 mês · dia 12",
		dates: ["12/12/2026", "12/01/2027", "12/02/2027"],
	});
});

test("draft preview starts at a future start date and stops at the end date", () => {
	expect(
		recurrenceDraftPreview(
			draft({ endDate: "2027-03-16", startDate: "2027-03-08", unit: "WEEK" }),
			"2026-12-12",
		)?.dates,
	).toEqual(["08/03/2027", "15/03/2027"]);
});

test("draft preview is empty while the schedule is incomplete", () => {
	expect(recurrenceDraftPreview(draft({ interval: "" }), "2026-12-12")).toBeUndefined();
	expect(recurrenceDraftPreview(draft({ dayOfMonth: "40" }), "2026-12-12")).toBeUndefined();
	expect(recurrenceDraftPreview(draft({ startDate: "" }), "2026-12-12")).toBeUndefined();
});
