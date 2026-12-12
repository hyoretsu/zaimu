import { LuPencil, LuUndo2 } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { ForeignOwner, isForeign, isReadOnly } from "@/components/sharing";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import type { MonthlyBudget } from "@/lib/monthly-budget-service";
import { cn } from "@/lib/utils";
import { budgetLabel } from "./budget-display";
import { budgetAdjustedChip } from "./budget-styles";
import { BudgetRowButton, BudgetRowConfirmButton } from "./BudgetRowButton";

/** Value of one plan in the chosen month, highlighted when it differs from the general plan. */
export function BudgetAdjustmentRow({
	item,
	adjustment,
	busyLabel,
	onEdit,
	onRestore,
}: {
	item: MonthlyBudget;
	adjustment?: MonthlyBudget;
	/** Announced beside the spinner that replaces the actions while the row is busy. */
	busyLabel?: string;
	onEdit: () => void;
	onRestore: () => void;
}) {
	return (
		<li
			className={cn(
				"relative grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2.5 px-3.5 py-3 not-first:border-t not-first:border-white/6",
				adjustment && "bg-[rgba(251,191,36,.04)]",
			)}
		>
			<div className="flex min-w-0 flex-col gap-1">
				<div className="flex min-w-0 flex-wrap items-center gap-1.5">
					<h3 className="m-0 min-w-0 text-[14.5px] font-bold [overflow-wrap:anywhere] text-[#f4f4f8]">
						{budgetLabel(item)}
					</h3>
					{isForeign(item) ? (
						<ForeignOwner access={item.access ?? "OWNER"} ownerId={item.ownerId ?? ""} />
					) : null}
					{adjustment ? <span className={budgetAdjustedChip}>Ajustado</span> : null}
				</div>
				<p className="m-0 text-[12.5px] text-[#8b8b9e]">
					{adjustment ? (
						<>
							Padrão:{" "}
							<PreferredMoneyAmount
								values={[{ amount: item.amount, currency: item.currency }]}
							/>
						</>
					) : (
						"Usando plano geral"
					)}
				</p>
			</div>
			<span
				className={cn(
					"text-[15px] font-extrabold whitespace-nowrap tabular-nums",
					adjustment ? "text-[#fde68a]" : "text-[#f4f4f8]",
				)}
			>
				<PreferredMoneyAmount
					values={[{ amount: adjustment?.amount ?? item.amount, currency: item.currency }]}
				/>
			</span>
			{isReadOnly(item) ? null : busyLabel ? (
				<span className="grid size-[34px] place-items-center" role="status">
					<CatSpinner />
					<span className="sr-only">{busyLabel}</span>
				</span>
			) : (
				<div className="flex gap-1.5">
					<BudgetRowButton
						label={`Ajustar ${budgetLabel(item)}`}
						onClick={onEdit}
						tooltip="Ajustar valor neste mês"
					>
						<LuPencil aria-hidden="true" />
					</BudgetRowButton>
					{adjustment && (
						<BudgetRowConfirmButton
							confirmation="Descartar ajuste e restaurar valor padrão?"
							label={`Restaurar padrão de ${budgetLabel(item)}`}
							onConfirm={onRestore}
							tooltip="Restaurar valor padrão"
						>
							<LuUndo2 aria-hidden="true" />
						</BudgetRowConfirmButton>
					)}
				</div>
			)}
		</li>
	);
}
