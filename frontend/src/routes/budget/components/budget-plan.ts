import {
	hasBudgetConflict,
	isMonthlyAdjustment,
	sameBudgetPlan,
	validateBudgetHierarchy,
} from "@zaimu/finance/monthly-budget";
import { ownerKey } from "@/components/sharing/ownership";
import type { MonthlyBudget, MonthlyBudgetInput } from "@/lib/monthly-budget-service";

const withAmount = (draft: MonthlyBudgetInput) => ({ ...draft, amount: draft.amount ?? 0 });

/** Whether the owner already has a plan of the same category and currency in the period, as the API checks it. */
export const isBudgetTaken = (
	budgets: readonly MonthlyBudget[],
	draft: MonthlyBudgetInput,
	ownerId: string,
	id?: string,
) =>
	hasBudgetConflict(
		budgets.filter(budget => ownerKey(budget) === ownerId),
		withAmount(draft),
		id,
	);

/** The plans a hierarchy change can affect: every ancestor of the chosen parent and the plans inside this one. */
function budgetLineage(budgets: readonly MonthlyBudget[], parentId: string | null | undefined, id?: string) {
	const byId = new Map(budgets.map(budget => [budget.id, budget]));
	const lineage = new Map<string, MonthlyBudget>();
	for (
		let ancestor = byId.get(parentId ?? "");
		ancestor && !lineage.has(ancestor.id);
		ancestor = byId.get(ancestor.parentBudgetId ?? "")
	)
		// A shared plan may sit inside one that is not visible here; the chain ends at it.
		lineage.set(
			ancestor.id,
			byId.has(ancestor.parentBudgetId ?? "") ? ancestor : { ...ancestor, parentBudgetId: null },
		);
	if (id) for (const budget of budgets) if (budget.parentBudgetId === id) lineage.set(budget.id, budget);
	return [...lineage.values()];
}

/**
 * Why the plan cannot sit inside its chosen parent, or nothing when the hierarchy is valid. Only its own
 * lineage counts, so a problem in an unrelated plan never blocks this one.
 */
export function budgetHierarchyError(
	budgets: readonly MonthlyBudget[],
	draft: MonthlyBudgetInput,
	id?: string,
): string | undefined {
	// A parent that is not visible here can only be checked by the API.
	const hidden = draft.parentBudgetId && !budgets.some(budget => budget.id === draft.parentBudgetId);
	try {
		validateBudgetHierarchy(
			budgetLineage(budgets, draft.parentBudgetId, id),
			{ ...withAmount(draft), ...(hidden ? { parentBudgetId: null } : {}) },
			id,
		);
		return undefined;
	} catch (error) {
		return error instanceof Error ? error.message : "Revise o orçamento principal.";
	}
}

/** First reason the form cannot be saved, or nothing when it can. */
export function budgetDraftError(draft: MonthlyBudgetInput): string | undefined {
	const amount = draft.amount ?? 0;
	if (!Number.isFinite(amount) || amount < 0 || (amount === 0 && draft.source !== "UNCATEGORIZED"))
		return "Informe a previsão mensal.";
	if (!draft.startMonth) return "Informe o início.";
	if (draft.endMonth && draft.endMonth < draft.startMonth)
		return "Fim deve ser igual ou posterior ao início.";
	if (draft.source === "TAG" && !draft.tag) return "Selecione uma etiqueta.";
	return undefined;
}

/** Plans in force in a month and the single-month records that override them. */
export function monthlyPlans(budgets: readonly MonthlyBudget[], month: string) {
	const samePlan = (a: MonthlyBudget, b: MonthlyBudget) =>
		ownerKey(a) === ownerKey(b) && sameBudgetPlan(a, b);
	const defaults = budgets.filter(
		item =>
			!isMonthlyAdjustment(item) &&
			item.startMonth <= month &&
			(!item.endMonth || item.endMonth >= month),
	);
	const adjustments = budgets.filter(item => isMonthlyAdjustment(item) && item.startMonth === month);
	return [...defaults, ...adjustments.filter(item => !defaults.some(base => samePlan(base, item)))].map(
		item => ({ adjustment: adjustments.find(row => samePlan(row, item)), item }),
	);
}
