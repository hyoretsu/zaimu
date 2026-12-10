import { type ReactNode, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";
import { DeleteRecordDialog, type DeleteRecordPreview } from "./DeleteRecordDialog";
import type { ItemAction } from "./TransactionListItem/ItemActions";

export { StatementRowTile } from "./StatementRowTile";

/** Time at the start of a statement row's metadata line. */
export function StatementTime({ children }: { children: ReactNode }) {
	return <span className="mr-0.5 text-xs text-[#8b8b9e] tabular-nums sm:text-[12.5px]">{children}</span>;
}

export { statementChip } from "./statement-styles";

const actionButton =
	"flex size-[34px] cursor-pointer items-center justify-center rounded-[11px] border border-white/8 bg-white/4 p-0 text-[#f4f4f8] transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-[15px]";

/** Icon buttons of a statement row; actions needing confirmation open a delete dialog previewing the row. */
export function StatementRowActions({
	actions,
	deleteTitle,
	preview,
}: {
	actions: ItemAction[];
	/** Title of the delete confirmation, e.g. "Excluir transação". */
	deleteTitle: string;
	preview: DeleteRecordPreview;
}) {
	const [confirming, setConfirming] = useState<ItemAction | null>(null);
	return (
		<>
			{actions.map(action => {
				const destructive = action.color === "destructive";
				return (
					<Tooltip key={action.text}>
						<TooltipTrigger asChild>
							<button
								aria-label={action.ariaLabel ?? action.text}
								className={cn(
									actionButton,
									destructive
										? "hover:border-[rgba(251,113,133,.35)] hover:bg-[rgba(251,113,133,.16)]"
										: "hover:border-white/18 hover:bg-white/10",
								)}
								disabled={action.disabled}
								onClick={action.onConfirm ? () => setConfirming(action) : action.onClick}
								type="button"
							>
								{action.icon}
							</button>
						</TooltipTrigger>
						<TooltipContent>{action.text}</TooltipContent>
					</Tooltip>
				);
			})}
			{confirming?.onConfirm ? (
				<DeleteRecordDialog
					description={confirming.confirmation ?? "Confirmar ação?"}
					onConfirm={confirming.onConfirm}
					onOpenChange={open => !open && setConfirming(null)}
					open
					preview={preview}
					title={deleteTitle}
				/>
			) : null}
		</>
	);
}

/**
 * Row of the transactions statement: aurora icon tile, title, a wrapping metadata line, the amount and the
 * actions. Desktop keeps the actions in their own column; phones stack them under the amount.
 */
export function StatementRow({
	actions,
	amount,
	className,
	icon,
	metadata,
	title,
}: {
	actions?: ReactNode;
	amount: ReactNode;
	className?: string;
	icon: ReactNode;
	metadata?: ReactNode;
	title: ReactNode;
}) {
	return (
		<div
			className={cn(
				"grid grid-cols-[36px_minmax(0,1fr)_auto] gap-x-3 px-3.5 py-[13px] [grid-template-areas:'icon_main_amount''icon_main_actions'] sm:grid-cols-[40px_minmax(0,1fr)_auto_auto] sm:items-center sm:gap-x-4 sm:px-5 sm:py-3.5 sm:[grid-template-areas:'icon_main_amount_actions']",
				className,
			)}
		>
			<div className="[grid-area:icon]">{icon}</div>
			<div className="flex min-w-0 flex-col gap-1.5 [grid-area:main] sm:gap-[7px]">
				<div className="flex min-w-0 items-center gap-1.5 sm:gap-2">{title}</div>
				{metadata ? (
					<div className="flex min-w-0 flex-wrap items-center gap-[5px] sm:gap-1.5">{metadata}</div>
				) : null}
			</div>
			<div className="flex flex-col items-end gap-0.5 text-right [grid-area:amount] [&_p]:m-0">
				{amount}
			</div>
			{actions ? (
				<div className="mt-2 flex justify-end gap-1.5 [grid-area:actions] sm:mt-0 sm:gap-1 sm:border-l sm:border-white/6 sm:pl-2">
					{actions}
				</div>
			) : null}
		</div>
	);
}
