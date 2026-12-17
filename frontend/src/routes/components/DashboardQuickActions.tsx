import { useLocation } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { LuPlus } from "react-icons/lu";
import { NewTransactionDialog } from "@/components/transactions";
import type { FlowCarry } from "@/components/transactions/NewTransactionDialog/TransactionFlow";
import type { PageAction } from "@/components/ui/page-action";

export interface DashboardQuickActionHandlers {
	openTransaction: () => void;
	/** Opens the dialog on a transfer with the destination and amount already filled in. */
	openTransfer: (preset: FlowCarry) => void;
}

/** "Nova transação" action and its dialog, which also registers card purchases. */
export function DashboardQuickActions({
	children,
}: {
	children: (actions: PageAction[] & DashboardQuickActionHandlers) => ReactNode;
}) {
	const pathname = useLocation().pathname;
	const [transactionOpen, setTransactionOpen] = useState(false);
	const [transferPreset, setTransferPreset] = useState<FlowCarry | undefined>(undefined);

	useEffect(() => {
		setTransactionOpen(false);
	}, [pathname]);

	return (
		<>
			{children(
				Object.assign(
					[
						{
							icon: LuPlus,
							label: "Nova transação",
							onClick: () => {
								setTransferPreset(undefined);
								setTransactionOpen(true);
							},
							variant: "default",
						},
					] as PageAction[],
					{
						openTransaction: () => {
							setTransferPreset(undefined);
							setTransactionOpen(true);
						},
						openTransfer: (preset: FlowCarry) => {
							setTransferPreset(preset);
							setTransactionOpen(true);
						},
					},
				),
			)}
			<NewTransactionDialog
				onOpenChange={setTransactionOpen}
				open={transactionOpen}
				transferPreset={transferPreset}
			/>
		</>
	);
}
