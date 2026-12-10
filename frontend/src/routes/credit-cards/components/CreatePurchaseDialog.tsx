import { useState } from "react";
import { FlowDialogShell } from "@/components/transactions/NewTransactionDialog/FlowDialogShell";
import { PurchaseFlow } from "@/components/transactions/NewTransactionDialog/PurchaseFlow";
import { SavedPane } from "@/components/transactions/NewTransactionDialog/SavedPane";
import { useDialogCloseReset } from "@/hooks/use-dialog-close-reset";

/** Registers a credit card purchase with the steps of the new transaction dialog, without the type picker. */
export function CreatePurchaseDialog({
	initialCardId,
	lockCard = false,
	onOpenChange,
	open,
}: {
	/** Card preselected when the dialog opens. */
	initialCardId?: string;
	/** Offers only the initial card. */
	lockCard?: boolean;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const [session, setSession] = useState(0);
	const [saved, setSaved] = useState<{ summary: string; title: string } | null>(null);
	const restart = () => {
		setSaved(null);
		setSession(current => current + 1);
	};
	useDialogCloseReset(open, restart);
	const close = () => onOpenChange(false);

	return (
		<FlowDialogShell
			description={saved ? "Tudo certo." : "A previsão da fatura é atualizada na hora."}
			onOpenChange={onOpenChange}
			open={open}
			title={saved ? saved.title : "Nova compra"}
		>
			{saved ? (
				<SavedPane
					newLabel="Nova compra"
					onClose={close}
					onNew={restart}
					summary={saved.summary}
					title={saved.title}
				/>
			) : (
				<PurchaseFlow
					initialCardId={initialCardId}
					key={session}
					lockCard={lockCard}
					onDiscard={close}
					onSaved={(title, summary) => setSaved({ summary, title })}
				/>
			)}
		</FlowDialogShell>
	);
}
