import { useState } from "react";
import { LuArrowLeftRight, LuX } from "react-icons/lu";
import {
	Dialog,
	DialogBody,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { useDialogCloseReset } from "@/hooks/use-dialog-close-reset";
import type { FinancialAccount } from "@/lib/api";
import { PurchaseFlow } from "./PurchaseFlow";
import { SavedPane } from "./SavedPane";
import { type TransactionKind, transactionKindInfo } from "./transaction-kinds";
import { TransactionFlow } from "./TransactionFlow";
import { TransactionTypePicker } from "./TransactionTypePicker";

export type { TransactionKind } from "./transaction-kinds";

const headerButton =
	"flex h-[38px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/4 text-[13px] font-semibold text-[#c4c4d2] transition-colors hover:bg-white/10";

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
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent
				className="dark gap-0 rounded-[28px] border border-white/9 p-0 text-[#f4f4f8] ring-0 sm:max-w-[500px]"
				showCloseButton={false}
				style={{
					background: "rgba(20,20,26,.96)",
					boxShadow: "inset 0 1px 0 rgba(255,255,255,.06),0 40px 80px -30px rgba(0,0,0,.9)",
				}}
			>
				<DialogHeader className="px-[22px] pt-[22px]">
					<div className="flex min-w-0 items-start gap-3.5">
						<div className="flex min-w-0 flex-1 flex-col gap-[3px]">
							<DialogTitle className="text-[19px] leading-tight font-extrabold tracking-[-0.02em]">
								{saved ? saved.title : (info?.title ?? "Nova transação")}
							</DialogTitle>
							<DialogDescription className="text-[13px] text-[#8b8b9e]">
								{saved
									? "Tudo certo."
									: !kind
										? "Escolha o tipo para começar."
										: kind === "CARD"
											? "A previsão da fatura é atualizada na hora."
											: "Informe os dados da movimentação."}
							</DialogDescription>
						</div>
						{kind && !saved ? (
							<button
								className={`${headerButton} px-3`}
								onClick={() => setKind(null)}
								type="button"
							>
								<LuArrowLeftRight aria-hidden="true" className="size-3.5" />
								Trocar tipo
							</button>
						) : null}
						<DialogClose asChild>
							<button aria-label="Fechar" className={`${headerButton} w-[38px]`} type="button">
								<LuX aria-hidden="true" className="size-4" />
							</button>
						</DialogClose>
					</div>
				</DialogHeader>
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
			</DialogContent>
		</Dialog>
	);
}
