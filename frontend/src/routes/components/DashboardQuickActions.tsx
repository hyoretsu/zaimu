import { useLocation } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { LuPlus } from "react-icons/lu";
import { NewTransactionDialog } from "@/components/transactions";
import type { PageAction } from "@/components/ui/page-action";

export interface DashboardQuickActionHandlers {
	openTransaction: () => void;
}

/** "Nova transação" action and its dialog, which also registers card purchases. */
export function DashboardQuickActions({
	children,
}: {
	children: (actions: PageAction[] & DashboardQuickActionHandlers) => ReactNode;
}) {
	const pathname = useLocation().pathname;
	const [transactionOpen, setTransactionOpen] = useState(false);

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
							onClick: () => setTransactionOpen(true),
							variant: "default",
						},
					] as PageAction[],
					{ openTransaction: () => setTransactionOpen(true) },
				),
			)}
			<NewTransactionDialog onOpenChange={setTransactionOpen} open={transactionOpen} />
		</>
	);
}
