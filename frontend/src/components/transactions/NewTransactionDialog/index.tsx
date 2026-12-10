import { useState } from "react";
import { LuArrowLeftRight } from "react-icons/lu";
import { DialogBody } from "@/components/ui/Dialog";
import { useDialogCloseReset } from "@/hooks/use-dialog-close-reset";
import type { FinancialAccount } from "@/lib/api";
import { FlowDialogShell, flowHeaderButton } from "./FlowDialogShell";
import { PurchaseFlow } from "./PurchaseFlow";
import { SavedPane } from "./SavedPane";
import { type TransactionKind, transactionKindInfo } from "./transaction-kinds";
import { TransactionFlow } from "./TransactionFlow";
import { TransactionTypePicker } from "./TransactionTypePicker";

export type { TransactionKind } from "./transaction-kinds";

/**
 * Single entry point to register money movements: the user picks the kind (expense, card purchase, income,
 * transfer or yield) and fills a required step plus optional details and extras.
 */
export function NewTransactionDialog({
	account,
	onOpenChange,
	open,
}: {
	/** Account the dialog was opened from; it is preselected and locked. */
	account?: FinancialAccount;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const [kind, setKind] = useState<TransactionKind | null>(null);
	const [session, setSession] = useState(0);
	const [saved, setSaved] = useState<{ summary: string; title: string } | null>(null);
	const restart = () => {
		setKind(null);
		setSaved(null);
		setSession(current => current + 1);
	};
	useDialogCloseReset(open, restart);
	const info = kind ? transactionKindInfo(kind) : null;
	const close = () => onOpenChange(false);
	const onSaved = (title: string, summary: string) => setSaved({ summary, title });

	return (
		<FlowDialogShell
			actions={
				kind && !saved ? (
					<button
						className={`${flowHeaderButton} px-3`}
						onClick={() => setKind(null)}
						type="button"
					>
						<LuArrowLeftRight aria-hidden="true" className="size-3.5" />
						Trocar tipo
					</button>
				) : null
			}
			description={
				saved
					? "Tudo certo."
					: !kind
						? "Escolha o tipo para começar."
						: kind === "CARD"
							? "A previsão da fatura é atualizada na hora."
							: "Informe os dados da movimentação."
			}
			onOpenChange={onOpenChange}
			open={open}
			title={saved ? saved.title : (info?.title ?? "Nova transação")}
		>
			{saved ? (
				<SavedPane onClose={close} onNew={restart} summary={saved.summary} title={saved.title} />
			) : !kind ? (
				<DialogBody className="m-0">
					<div className="px-[22px] pt-5 pb-[22px]">
						<TransactionTypePicker onPick={setKind} />
					</div>
				</DialogBody>
			) : kind === "CARD" ? (
				<PurchaseFlow key={session} onDiscard={close} onSaved={onSaved} />
			) : (
				<TransactionFlow
					account={account}
					key={`${session}-${kind}`}
					kind={kind}
					onDiscard={close}
					onSaved={onSaved}
				/>
			)}
		</FlowDialogShell>
	);
}
