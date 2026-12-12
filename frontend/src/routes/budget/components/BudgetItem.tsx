import type { ReactNode } from "react";
import { LuCalendarRange, LuPencil, LuTrash2 } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { ForeignOwner, isForeign, isReadOnly } from "@/components/sharing";
import { AuroraTile } from "@/components/ui/GlassDialog";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { getLocalDateKey } from "@/lib/date";
import type { MonthlyBudget } from "@/lib/monthly-budget-service";
import { cn } from "@/lib/utils";
import { budgetCategoryLabel, budgetLabel, budgetSources } from "./budget-display";
import { budgetPeriodLabel } from "./budget-period";
import { budgetChip, budgetGlassCard } from "./budget-styles";
import { BudgetRowButton, BudgetRowConfirmButton } from "./BudgetRowButton";

/** One plan: a glass card in the general plan, or a smaller row inside the plan it belongs to. */
export function BudgetItem({
	busyLabel,
	children,
	index,
	item,
	nested = false,
	onDelete,
	onEdit,
}: {
	/** Text beside the spinner that replaces the actions while the plan is busy, e.g. "Excluindo…". */
	busyLabel?: string;
	children?: ReactNode;
	/** Position in its list, which staggers the entrance. */
	index: number;
	item: MonthlyBudget;
	nested?: boolean;
	onDelete: () => void;
	onEdit: () => void;
}) {
	const source = budgetSources[item.source];
	const period = budgetPeriodLabel(item, getLocalDateKey().slice(0, 7));
	const foreign = isForeign(item);
	return (
		<li
			className={cn(
				"min-w-0",
				nested
					? "not-first:border-t not-first:border-white/6"
					: cn(
							budgetGlassCard,
							"[animation:zgRise_.3s_ease_backwards] overflow-hidden rounded-[20px] lg:rounded-[22px]",
						),
			)}
			style={nested ? undefined : { animationDelay: `${Math.min(index, 8) * 0.04}s` }}
		>
			<div
				className={cn(
					"relative grid items-center gap-x-3 gap-y-2.5 sm:gap-x-3.5",
					nested
						? "grid-cols-[32px_minmax(0,1fr)_auto] p-3 sm:grid-cols-[36px_minmax(0,1fr)_auto_auto] sm:px-4"
						: "grid-cols-[40px_minmax(0,1fr)_auto] p-3.5 sm:grid-cols-[44px_minmax(0,1fr)_auto_auto] sm:px-[18px] sm:py-4",
				)}
			>
				<AuroraTile
					className={nested ? "rounded-[10px]! sm:size-9!" : "rounded-[13px]! sm:size-11!"}
					size={nested ? 32 : 40}
				>
					<source.icon className={nested ? "size-3.5" : "size-[17px] sm:size-[18px]"} />
				</AuroraTile>
				<div className="flex min-w-0 flex-col gap-[5px]">
					{item.name ? (
						<h3
							className={cn(
								"m-0 min-w-0 font-bold [overflow-wrap:anywhere] text-[#f4f4f8]",
								nested ? "text-sm" : "text-[15px] sm:text-base",
							)}
						>
							{item.name}
						</h3>
					) : null}
					<div className="flex min-w-0 flex-wrap items-center gap-[5px]">
						<span className={cn(budgetChip, "max-w-full min-w-0 font-medium")}>
							<source.icon aria-hidden="true" className="size-[11px] shrink-0" />
							<span className="truncate">{budgetCategoryLabel(item)}</span>
						</span>
						{period ? (
							<span className={cn(budgetChip, "font-medium")}>
								<LuCalendarRange aria-hidden="true" className="size-[11px]" />
								{period}
							</span>
						) : null}
						{foreign ? (
							<ForeignOwner access={item.access ?? "OWNER"} ownerId={item.ownerId ?? ""} />
						) : null}
					</div>
				</div>
				<div className={cn("text-right", isReadOnly(item) && "sm:col-span-2")}>
					<p
						className={cn(
							"m-0 font-extrabold whitespace-nowrap text-[#f4f4f8] tabular-nums",
							nested ? "text-sm" : "text-[15px] sm:text-[17px]",
						)}
					>
						<PreferredMoneyAmount values={[{ amount: item.amount, currency: item.currency }]} />
					</p>
					<p className="m-0 mt-0.5 text-xs text-[#8b8b9e]">por mês</p>
				</div>
				{isReadOnly(item) ? null : (
					<div className="col-span-full flex items-center justify-end gap-1.5 border-t border-dashed border-white/7 pt-2.5 sm:col-span-1 sm:border-0 sm:pt-0">
						{busyLabel ? (
							<span
								className="flex h-[34px] items-center gap-2 text-[12.5px] text-[#a3a3b4]"
								role="status"
							>
								<CatSpinner />
								{busyLabel}
							</span>
						) : (
							<>
								<BudgetRowButton
									label={`Editar ${budgetLabel(item)}`}
									onClick={onEdit}
									tooltip="Editar plano geral"
								>
									<LuPencil aria-hidden="true" />
								</BudgetRowButton>
								<BudgetRowConfirmButton
									confirmation="Excluir planejamento permanentemente?"
									label={`Excluir ${budgetLabel(item)}`}
									onConfirm={onDelete}
									tooltip="Excluir"
								>
									<LuTrash2 aria-hidden="true" />
								</BudgetRowConfirmButton>
							</>
						)}
					</div>
				)}
			</div>
			{children}
		</li>
	);
}
