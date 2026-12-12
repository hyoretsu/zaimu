import { useState } from "react";
import { LuCalendarCog, LuCalendarDays } from "react-icons/lu";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import {
	glassDialogBody,
	GlassDialogContent,
	GlassDialogFooter,
	GlassDialogHeader,
	glassSecondaryButton,
} from "@/components/ui/GlassDialog";
import type { MonthlyBudget, MonthlyBudgetInput } from "@/lib/monthly-budget-service";
import { cn } from "@/lib/utils";
import { monthlyPlans } from "./budget-plan";
import { budgetGlassCard, budgetHint } from "./budget-styles";
import { BudgetAdjustmentForm } from "./BudgetAdjustmentForm";
import { BudgetAdjustmentRow } from "./BudgetAdjustmentRow";
import { BudgetOverview } from "./BudgetOverview";

/** Availability and plans of one month, where each plan can take a value of its own. */
export function BudgetAdjustmentsDialog({
	budgets,
	busyLabels,
	month,
	saving,
	onMonthChange,
	onSave,
	onRemove,
	onClose,
}: {
	budgets: MonthlyBudget[];
	/** What each busy plan or adjustment is doing, by id. */
	busyLabels: ReadonlyMap<string, string>;
	month: string;
	saving: boolean;
	onMonthChange: (month: string) => void;
	onSave: (input: MonthlyBudgetInput, id?: string) => Promise<unknown>;
	onRemove: (id: string) => void;
	onClose: () => void;
}) {
	const [editing, setEditing] = useState<{ item: MonthlyBudget; adjustment?: MonthlyBudget } | null>(null);
	const rows = monthlyPlans(budgets, month);
	return (
		<Dialog
			onOpenChange={open => {
				if (!open && !saving) onClose();
			}}
			open
		>
			<GlassDialogContent width={600}>
				<GlassDialogHeader
					closeDisabled={saving}
					icon={
						editing ? (
							<LuCalendarCog className="size-[18px]" />
						) : (
							<LuCalendarDays className="size-[18px]" />
						)
					}
					title={editing ? "Ajustar valor do mês" : "Ajustes por mês"}
				/>
				{editing ? (
					<BudgetAdjustmentForm
						adjustment={editing.adjustment}
						item={editing.item}
						month={month}
						onDiscard={() => setEditing(null)}
						onSave={onSave}
						pending={saving}
					/>
				) : (
					<>
						<DialogBody className="m-0 min-h-0 flex-1">
							<div className={cn(glassDialogBody, "gap-4")}>
								<p className={budgetHint}>
									Altere somente o mês escolhido. O plano geral continua valendo nos demais
									meses.
								</p>
								<BudgetOverview month={month} onMonthChange={onMonthChange} />
								{rows.length ? (
									<ul
										aria-label="Planejamentos do mês"
										className={cn(
											budgetGlassCard,
											"m-0 list-none overflow-hidden rounded-[18px] p-0",
										)}
									>
										{rows.map(({ adjustment, item }) => (
											<BudgetAdjustmentRow
												adjustment={adjustment}
												busyLabel={
													busyLabels.get(item.id) ??
													(adjustment && busyLabels.get(adjustment.id))
												}
												item={item}
												key={item.id}
												onEdit={() => setEditing({ adjustment, item })}
												onRestore={() => {
													if (adjustment) onRemove(adjustment.id);
												}}
											/>
										))}
									</ul>
								) : (
									<p className="m-0 py-3 text-[13.5px] text-[#8b8b9e]">
										Nenhum planejamento vigente neste mês.
									</p>
								)}
							</div>
						</DialogBody>
						<GlassDialogFooter>
							<button className={glassSecondaryButton} onClick={onClose} type="button">
								Fechar
							</button>
						</GlassDialogFooter>
					</>
				)}
			</GlassDialogContent>
		</Dialog>
	);
}
