import { describe, expect, test } from "bun:test";
import type { MonthlyBudget } from "@/lib/monthly-budget-service";
import { budgetDraftError, budgetHierarchyError, isBudgetTaken, monthlyPlans } from "./budget-plan";

const plan = (overrides: Partial<MonthlyBudget> & Record<string, unknown> = {}) =>
	({
		amount: 100,
		currency: "BRL",
		endMonth: null,
		id: "base",
		name: "Casa",
		parentBudgetId: null,
		source: "STATEMENTS",
		startMonth: "2026-01",
		tag: null,
		userId: "me",
		...overrides,
	}) as MonthlyBudget;

describe("isBudgetTaken", () => {
	test("only compares plans of the same owner", () => {
		const shared = plan({ access: "EDIT", id: "shared", ownerId: "marina" });
		expect(isBudgetTaken([shared], plan({ id: "new" }), "")).toBe(false);
		expect(isBudgetTaken([shared], plan({ id: "new" }), "marina")).toBe(true);
	});
	test("ignores the plan being edited and periods that do not overlap", () => {
		const current = plan({ endMonth: "2026-06" });
		expect(isBudgetTaken([current], current, "", "base")).toBe(false);
		expect(isBudgetTaken([current], plan({ id: "new", startMonth: "2026-07" }), "")).toBe(false);
	});
});

describe("budgetDraftError", () => {
	test("requires an amount except for plans without category", () => {
		expect(budgetDraftError(plan({ amount: 0 }))).toBe("Informe a previsão mensal.");
		expect(budgetDraftError(plan({ amount: 0, source: "UNCATEGORIZED" }))).toBeUndefined();
	});
	test("rejects an end before the start and a tag plan without a tag", () => {
		expect(budgetDraftError(plan({ endMonth: "2025-12" }))).toBe(
			"Fim deve ser igual ou posterior ao início.",
		);
		expect(budgetDraftError(plan({ source: "TAG" }))).toBe("Selecione uma etiqueta.");
	});
});

test("budgetHierarchyError ignores unrelated plans and parents that are not visible", () => {
	const orphan = plan({ id: "orphan", parentBudgetId: "hidden" });
	expect(budgetHierarchyError([orphan], plan({ id: "new" }))).toBeUndefined();
	expect(budgetHierarchyError([orphan], plan({ parentBudgetId: "orphan" }), "new")).toBeUndefined();
	expect(budgetHierarchyError([orphan], orphan, "orphan")).toBeUndefined();
});

test("budgetHierarchyError rejects cycles and plans that no longer cover the ones inside them", () => {
	const child = plan({ id: "child", parentBudgetId: "base" });
	expect(budgetHierarchyError([plan(), child], plan({ parentBudgetId: "child" }), "base")).toBe(
		"Categorias de orçamento não podem formar um ciclo.",
	);
	expect(budgetHierarchyError([plan(), child], plan({ endMonth: "2026-06" }), "base")).toBe(
		"Vigência da subcategoria deve estar dentro da vigência do orçamento principal.",
	);
});

test("budgetHierarchyError explains a parent in another currency", () => {
	const parent = plan({ currency: "USD", id: "parent" });
	expect(budgetHierarchyError([parent], plan({ parentBudgetId: "parent" }))).toBe(
		"Subcategoria deve usar a moeda do orçamento principal.",
	);
	expect(budgetHierarchyError([parent], plan())).toBeUndefined();
});

describe("monthlyPlans", () => {
	const month = "2026-03";
	const adjustment = plan({ amount: 250, endMonth: month, id: "adjustment", startMonth: month });
	test("pairs each plan in force with its adjustment of the month", () => {
		const ended = plan({ endMonth: "2026-02", id: "ended", source: "RESERVE" });
		const rows = monthlyPlans([plan(), ended, adjustment], month);
		expect(rows.map(row => [row.item.id, row.adjustment?.id])).toEqual([["base", "adjustment"]]);
		expect(monthlyPlans([plan(), adjustment], "2026-04")[0]?.adjustment).toBeUndefined();
	});
	test("never pairs a plan with the adjustment of another owner", () => {
		const shared = plan({ access: "EDIT", id: "shared", ownerId: "marina" });
		const rows = monthlyPlans([plan(), shared, adjustment], month);
		expect(rows.map(row => [row.item.id, row.adjustment?.id])).toEqual([
			["base", "adjustment"],
			["shared", undefined],
		]);
	});
});
