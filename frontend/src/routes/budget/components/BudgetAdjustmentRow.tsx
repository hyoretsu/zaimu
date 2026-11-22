import { LuPencil, LuUndo2 } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { isForeign, isReadOnly, OwnerBadge, useOwnerStripe } from "@/components/sharing";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import type { MonthlyBudget } from "@/lib/monthly-budget-service";
import { cn } from "@/lib/utils";
import { budgetSourceLabel } from "./budget-display";

export function BudgetAdjustmentRow({
	item,
	adjustment,
	pending,
	onEdit,
	onRestore,
}: {
	item: MonthlyBudget;
	adjustment?: MonthlyBudget;
	pending: boolean;
	onEdit: () => void;
	onRestore: () => void;
}) {
	const ownerStripe = useOwnerStripe();
	return (
		<li
			className={cn(
				"flex min-w-0 flex-wrap items-center justify-between gap-3 py-3",
				isForeign(item) && "pl-3",
				ownerStripe(item),
			)}
		>
			<div className="min-w-0 flex-1">
				<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
					<h3 className="truncate font-medium">{item.name || budgetSourceLabel(item)}</h3>
					{isForeign(item) && (
						<OwnerBadge access={item.access ?? "OWNER"} ownerId={item.ownerId ?? ""} />
					)}
				</div>
				<p className="text-muted-foreground text-xs">
					{adjustment
						? "Padrão: $<PreferredMoneyAmount values={[{ amount: item.amount, currency: item.currency }]} />"
						: "Usando plano geral"}
				</p>
			</div>
			<span className="font-semibold tabular-nums">
				<PreferredMoneyAmount
					values={[{ amount: adjustment?.amount ?? item.amount, currency: item.currency }]}
				/>
			</span>
			{!isReadOnly(item) && (
				<ActionGroup>
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								aria-label={`Ajustar ${item.name || budgetSourceLabel(item)}`}
								disabled={pending}
								onClick={onEdit}
								size="icon-sm"
								variant="outline"
							>
								<LuPencil />
							</Button>
						</TooltipTrigger>
						<TooltipContent>Ajustar valor neste mês</TooltipContent>
					</Tooltip>
					{adjustment && (
						<Tooltip>
							<TooltipTrigger asChild>
								<span>
									<ConfirmActionButton
										aria-label={`Restaurar padrão de ${item.name || budgetSourceLabel(item)}`}
										confirmation="Descartar ajuste e restaurar valor padrão?"
										disabled={pending}
										onConfirm={onRestore}
										size="icon-sm"
										variant="outline"
									>
										<LuUndo2 />
									</ConfirmActionButton>
								</span>
							</TooltipTrigger>
							<TooltipContent>Restaurar valor padrão</TooltipContent>
						</Tooltip>
					)}
				</ActionGroup>
			)}
		</li>
	);
}
