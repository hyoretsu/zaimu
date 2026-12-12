import { describe, expect, test } from "bun:test";
import type { Recurrence } from "@/lib/recurrence";
import {
	filterRecurringItems,
	formatNextOccurrence,
	groupRecurringItems,
	nextOccurrence,
} from "./recurring-groups";
import type { RecurringListItemData } from "./types";

const recurrence = (overrides: Partial<Recurrence>) =>
	({
		amount: 10,
		currency: "BRL",
		dayOfMonth: 15,
		interval: 1,
		isActive: true,
		movement: "EXPENSE",
		name: "Item",
		startDate: "2026-01-01",
		unit: "MONTH",
		...overrides,
	}) as Recurrence;

const item = (
	title: string,
	overrides: Partial<Recurrence> = {},
	extra: Partial<RecurringListItemData> = {},
) =>
	({
		active: true,
		amount: 10,
		direction: "EXPENSE",
		id: title,
		monthlyAmount: 10,
		recurrence: recurrence(overrides),
		startDate: "2026-01-01",
		title,
		...extra,
	}) as RecurringListItemData;

describe("next occurrence", () => {
	test("returns the first date from today", () => {
		expect(nextOccurrence(item("A"), "2026-12-12")).toBe("2026-12-15");
		expect(nextOccurrence(item("A"), "2026-12-16")).toBe("2027-01-15");
	});

	test("is empty for incomplete or finished schedules", () => {
		expect(nextOccurrence(item("A", { needsConfiguration: true }), "2026-12-12")).toBeUndefined();
		expect(nextOccurrence(item("A", { endDate: "2026-06-30" }), "2026-12-12")).toBeUndefined();
	});
});

describe("grouping", () => {
	test("orders groups by urgency and rows by next date", () => {
		const groups = groupRecurringItems(
			[
				item("Depois", { dayOfMonth: 5 }),
				item("Mês", { dayOfMonth: 28 }),
				item("Semana B", { dayOfMonth: 14 }),
				item("Semana A", { dayOfMonth: 13 }),
				item("Pendente", { needsConfiguration: true }),
			],
			"2026-12-12",
			"2026-12-31",
		);
		expect(groups.map(group => group.id)).toEqual(["attention", "week", "month", "later"]);
		expect(groups[1]!.items.map(entry => entry.title)).toEqual(["Semana A", "Semana B"]);
	});
});

describe("search", () => {
	test("matches name, account, store and tags ignoring accents", () => {
		const items = [
			item("Ônibus", {}, { accountName: "Nubank" }),
			item("Academia", {}, { storeName: "Smart Fit", tags: ["saúde"] }),
		];
		expect(filterRecurringItems(items, "onibus").map(entry => entry.title)).toEqual(["Ônibus"]);
		expect(filterRecurringItems(items, "nubank").map(entry => entry.title)).toEqual(["Ônibus"]);
		expect(filterRecurringItems(items, "smart").map(entry => entry.title)).toEqual(["Academia"]);
		expect(filterRecurringItems(items, "saude").map(entry => entry.title)).toEqual(["Academia"]);
		expect(filterRecurringItems(items, " ")).toHaveLength(2);
	});
});

describe("next date label", () => {
	test("names today and tomorrow", () => {
		expect(formatNextOccurrence("2026-12-12", "2026-12-12")).toBe("Hoje");
		expect(formatNextOccurrence("2026-12-13", "2026-12-12")).toBe("Amanhã");
		expect(formatNextOccurrence("2026-12-15", "2026-12-12")).toBe("ter, 15 dez");
	});
});
