import { useEffect, useRef, useState } from "react";
import { LuArrowLeftRight } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { DialogBody } from "@/components/ui/Dialog";
import { useDialogCloseReset } from "@/hooks/use-dialog-close-reset";
import type { FinancialAccount } from "@/lib/api";
import { useAuthStore } from "@/stores/auth";
import { FlowDialogShell } from "./FlowDialogShell";
import { KindSwitch } from "./KindSwitch";
import { LoanPurchaseFlow } from "./LoanPurchaseFlow";
import { PurchaseFlow } from "./PurchaseFlow";
import { SavedPane } from "./SavedPane";
import {
	MOVEMENT_KINDS,
	type MovementKind,
	PICKER_KINDS,
	type PickerKind,
	transactionKindInfo,
} from "./transaction-kinds";
import { type CashKind, type FlowCarry, TransactionFlow } from "./TransactionFlow";
import { TransactionTypePicker } from "./TransactionTypePicker";

export type { TransactionKind } from "./transaction-kinds";

type PurchaseMethod = "CARD" | "LOAN";

const PURCHASE_METHODS: { id: PurchaseMethod; label: string }[] = [
	{ id: "CARD", label: "Cartão" },
	{ id: "LOAN", label: "Crédito da loja" },
];

/**
 * Single entry point to register money movements: the user picks movement (expense, income or transfer),
 * purchase (card or store credit) or yield, and fills a required step plus optional details and extras.
 */
export function NewTransactionDialog({
	account,
	onOpenChange,
	open,
	transferPreset,
}: {
	/** Account the dialog was opened from; it is preselected and locked. */
	account?: FinancialAccount;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	/** Opens straight on a transfer with these accounts and amount filled in. */
	transferPreset?: FlowCarry;
}) {
	const [kind, setKind] = useState<PickerKind | null>(null);
	const [movement, setMovement] = useState<MovementKind>("EXPENSE");
	const [method, setMethod] = useState<PurchaseMethod>("CARD");
	const [session, setSession] = useState(0);
	const [saved, setSaved] = useState<{ summary: string; title: string } | null>(null);
	// Latest accounts and amount of the movement flow; survives switching between expense, income and transfer.
	const carryRef = useRef<FlowCarry | undefined>(undefined);
	const [carry, setCarry] = useState<FlowCarry | undefined>(undefined);
	const trackCarry = useRef((value: FlowCarry) => {
		carryRef.current = value;
	}).current;
	const switchMovement = (next: MovementKind) => {
		setCarry(carryRef.current);
		setMovement(next);
	};
	const restart = () => {
		carryRef.current = undefined;
		setCarry(undefined);
		setKind(null);
		setMovement("EXPENSE");
		setMethod("CARD");
		setSaved(null);
		setSession(current => current + 1);
	};
	useDialogCloseReset(open, restart);
	useEffect(() => {
		if (!open || !transferPreset) return;
		carryRef.current = transferPreset;
		setCarry(transferPreset);
		setMovement("TRANSFER");
		setKind("MOVEMENT");
		setSession(current => current + 1);
	}, [open, transferPreset]);
	const title =
		kind === "MOVEMENT"
			? transactionKindInfo(movement).title
			: kind === "PURCHASE"
				? method === "LOAN"
					? "Nova compra no crédito da loja"
					: "Nova compra"
				: PICKER_KINDS.find(item => item.id === kind)?.title;
	const flowKind: CashKind = kind === "MOVEMENT" ? movement : "YIELD";
	// Store credit needs the account to sync loans; guests keep the card flow only.
	const isGuest = useAuthStore(state => state.isGuestMode);
	const close = () => onOpenChange(false);
	const onSaved = (title: string, summary: string) => setSaved({ summary, title });

	return (
		<FlowDialogShell
			actions={
				kind && !saved ? (
					<Button
						onClick={() => {
							carryRef.current = undefined;
							setCarry(undefined);
							setKind(null);
						}}
						size="lg"
						type="button"
						variant="outline"
					>
						<LuArrowLeftRight aria-hidden="true" className="size-3.5" />
						Trocar tipo
					</Button>
				) : null
			}
			description={
				saved
					? "Tudo certo."
					: !kind
						? "Escolha o tipo para começar."
						: kind === "PURCHASE"
							? method === "CARD"
								? "A previsão da fatura é atualizada na hora."
								: "O total das parcelas vira um empréstimo da loja."
							: "Informe os dados da movimentação."
			}
			onOpenChange={onOpenChange}
			open={open}
			title={saved ? saved.title : (title ?? "Nova transação")}
		>
			{saved ? (
				<SavedPane onClose={close} onNew={restart} summary={saved.summary} title={saved.title} />
			) : !kind ? (
				<DialogBody className="m-0">
					<div className="px-[22px] pt-5 pb-[22px]">
						<TransactionTypePicker onPick={setKind} />
					</div>
				</DialogBody>
			) : kind === "PURCHASE" ? (
				<>
					{isGuest ? null : (
						<KindSwitch
							label="Forma de pagamento"
							onValueChange={setMethod}
							options={PURCHASE_METHODS}
							value={method}
						/>
					)}
					{method === "LOAN" && !isGuest ? (
						<LoanPurchaseFlow key={`${session}-loan`} onDiscard={close} onSaved={onSaved} />
					) : (
						<PurchaseFlow key={`${session}-card`} onDiscard={close} onSaved={onSaved} />
					)}
				</>
			) : (
				<>
					{kind === "MOVEMENT" ? (
						<KindSwitch
							label="Tipo de movimentação"
							onValueChange={switchMovement}
							options={MOVEMENT_KINDS}
							value={movement}
						/>
					) : null}
					<TransactionFlow
						account={account}
						carry={kind === "MOVEMENT" ? carry : undefined}
						key={`${session}-${flowKind}`}
						kind={flowKind}
						onCarryChange={trackCarry}
						onDiscard={close}
						onSaved={onSaved}
					/>
				</>
			)}
		</FlowDialogShell>
	);
}
