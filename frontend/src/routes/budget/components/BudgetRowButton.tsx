import type { ReactNode } from "react";
import { LuCheck } from "react-icons/lu";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";
import { budgetIconButton } from "./budget-styles";

const rowButton = cn(budgetIconButton, "size-[34px]");

/** Icon action of a budget row, with its name in a tooltip. */
export function BudgetRowButton({
	children,
	label,
	onClick,
	tooltip,
}: {
	children: ReactNode;
	label: string;
	onClick: () => void;
	tooltip: string;
}) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<button aria-label={label} className={rowButton} onClick={onClick} type="button">
					{children}
				</button>
			</TooltipTrigger>
			<TooltipContent>{tooltip}</TooltipContent>
		</Tooltip>
	);
}

/** Destructive icon action that asks for a second click. */
export function BudgetRowConfirmButton({
	children,
	confirmation,
	label,
	onConfirm,
	tooltip,
}: {
	children: ReactNode;
	confirmation: string;
	label: string;
	onConfirm: () => void;
	tooltip: string;
}) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span>
					<ConfirmActionButton
						aria-label={label}
						className={cn(
							rowButton,
							"hover:border-[rgba(251,113,133,.35)] hover:bg-[rgba(251,113,133,.16)] hover:text-[#fecdd3]",
						)}
						confirmation={confirmation}
						confirmChildren={<LuCheck aria-hidden="true" />}
						onConfirm={onConfirm}
						size="icon-sm"
						variant="ghost"
					>
						{children}
					</ConfirmActionButton>
				</span>
			</TooltipTrigger>
			<TooltipContent>{tooltip}</TooltipContent>
		</Tooltip>
	);
}
