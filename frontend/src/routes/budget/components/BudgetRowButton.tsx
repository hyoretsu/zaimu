import type { ReactNode } from "react";
import { LuCheck } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";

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
				<Button aria-label={label} onClick={onClick} size="icon-md" variant="outline">
					{children}
				</Button>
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
						className="hover:border-[rgba(251,113,133,.35)] hover:bg-[rgba(251,113,133,.16)] hover:text-[#fecdd3]"
						confirmation={confirmation}
						confirmChildren={<LuCheck aria-hidden="true" />}
						onConfirm={onConfirm}
						size="icon-md"
						variant="outline"
					>
						{children}
					</ConfirmActionButton>
				</span>
			</TooltipTrigger>
			<TooltipContent>{tooltip}</TooltipContent>
		</Tooltip>
	);
}
