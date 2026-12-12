import type { MonthlyBudget } from "@/lib/monthly-budget-service";
import { budgetLabel } from "./budget-display";
import { BudgetItem } from "./BudgetItem";

/** The general plan, or the plans included in `parent`, each followed by the ones inside it. */
export function BudgetList({
	budgets,
	busyLabels,
	onDelete,
	onEdit,
	parent,
}: {
	budgets: MonthlyBudget[];
	/** What each busy plan is doing, by id. */
	busyLabels: ReadonlyMap<string, string>;
	onDelete: (id: string) => void;
	onEdit: (item: MonthlyBudget) => void;
	parent?: MonthlyBudget;
}) {
	const items = budgets.filter(item =>
		parent
			? item.parentBudgetId === parent.id
			: !item.parentBudgetId || !budgets.some(candidate => candidate.id === item.parentBudgetId),
	);
	if (!items.length) return null;
	const label = parent ? `Incluídos em ${budgetLabel(parent)}` : "Plano geral";
	const rows = items.map((item, index) => (
		<BudgetItem
			busyLabel={busyLabels.get(item.id)}
			index={index}
			item={item}
			key={item.id}
			nested={Boolean(parent)}
			onDelete={() => onDelete(item.id)}
			onEdit={() => onEdit(item)}
		>
			<BudgetList
				budgets={budgets}
				busyLabels={busyLabels}
				onDelete={onDelete}
				onEdit={onEdit}
				parent={item}
			/>
		</BudgetItem>
	));
	if (!parent)
		return (
			<ul aria-label={label} className="m-0 flex min-w-0 list-none flex-col gap-3 p-0">
				{rows}
			</ul>
		);
	return (
		<div className="mx-2.5 mb-2.5 min-w-0 rounded-r-2xl border-l-2 border-[oklch(0.7_0.18_285/.4)] bg-white/[.025] sm:mr-4 sm:mb-3.5 sm:ml-[30px]">
			<p className="m-0 px-3 pt-2.5 pb-0.5 text-[11px] font-bold tracking-[.08em] [overflow-wrap:anywhere] text-[#8b8b9e] uppercase sm:px-4">
				{label}
			</p>
			<ul aria-label={label} className="m-0 list-none p-0">
				{rows}
			</ul>
		</div>
	);
}
