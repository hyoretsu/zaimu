import { type SyntheticEvent, useEffect, useState } from "react";
import { CurrencySelect } from "@/components/currency/CurrencySelect";
import { DebtPersonPicker, DebtSplitEditor } from "@/components/debts";
import { CreateForField } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { FormFieldRow } from "@/components/ui/FormFieldRow";
import { MoneyField } from "@/components/ui/MoneyField";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useDialogCloseReset } from "@/hooks/use-dialog-close-reset";
import type { DebtSplitInput } from "@/lib/api";
import { runBackgroundModalAction } from "@/lib/background-modal-actions";
import { getLocalDateKey } from "@/lib/date";
import { calculateDebtSplit } from "@/lib/debt-split";
import { parseMaskedMoney } from "@/lib/masked-money";
import { useCurrencyStore } from "@/stores/currency";

interface DebtOriginFields {
	amount: number;
	currency: string;
	date?: null | string;
	description?: string;
	dueDate?: string;
	isOwedToMe: boolean;
}

export interface CreateDebtOriginDraft extends DebtOriginFields {
	debtSplit: DebtSplitInput;
	/** Owner of the shared ledger the debt is created in; `""`/absent is the user's own ledger. */
	ownerId?: string;
}

export interface UpdateDebtOriginDraft extends DebtOriginFields {
	/** Owner of the shared ledger being edited; `""`/absent is the user's own ledger. */
	ownerId?: string;
	/** Absent when the debt was created by another account, which keeps its person. */
	personId?: string;
}

type CreateDebtDialogProps =
	| {
			mode: "create";
			initialDraft?: CreateDebtOriginDraft;
			/** Ledger preselected in the "Criar para" field (the one the page is showing). */
			initialOwnerId?: string;
			initialPersonId?: string;
			onOpenChange: (open: boolean) => void;
			onSaved: () => Promise<unknown> | unknown;
			onSubmit: (draft: CreateDebtOriginDraft) => Promise<void>;
			open: boolean;
			pending: boolean;
	  }
	| {
			initialValue: UpdateDebtOriginDraft;
			eventId: string;
			/** The debt belongs to another creator's ledger: its person cannot be changed. */
			personLocked?: boolean;
			onSaved: () => Promise<unknown> | unknown;
			mode: "edit";
			onOpenChange: (open: boolean) => void;
			onSubmit: (draft: UpdateDebtOriginDraft) => Promise<void>;
			open: boolean;
			pending: boolean;
	  };

const initialDebtSplit = (personId = ""): DebtSplitInput => ({
	mode: "SHARES",
	ownerShares: null,
	participants: [{ debtPersonId: personId, shares: 1 }],
});

export function CreateDebtDialog({ ...props }: CreateDebtDialogProps) {
	const { mode, onOpenChange, open, pending } = props;
	const initialValue = props.mode === "edit" ? props.initialValue : null;
	const recovered = props.mode === "create" ? props.initialDraft : undefined;
	const initialPersonId = props.mode === "create" ? props.initialPersonId : undefined;
	const initialOwnerId = props.mode === "create" ? (props.initialOwnerId ?? "") : "";
	const personLocked = props.mode === "edit" && !!props.personLocked;
	const effectiveCurrency = useCurrencyStore(state => state.currency);
	const [selectedCurrency, setCurrency] = useState<string | null>(null);
	const currency = selectedCurrency ?? initialValue?.currency ?? effectiveCurrency;
	const [amount, setAmount] = useState("");
	const [date, setDate] = useState(getLocalDateKey);
	const [dueDate, setDueDate] = useState("");
	const [description, setDescription] = useDebouncedInput("", () => undefined);
	const [personId, setPersonId] = useState("");
	const [createOwnerId, setCreateOwnerId] = useState(initialOwnerId);
	// Opened from a person's card the ledger is that person's, so the field is not offered.
	const ownerId = props.mode === "edit" ? (props.initialValue.ownerId ?? "") : createOwnerId;
	const [editedSplit, setDebtSplit] = useState<DebtSplitInput>(() => initialDebtSplit(initialPersonId));
	// Opened from a person's card: the debt is exclusive with that person, so no split is edited.
	const debtSplit = initialPersonId ? initialDebtSplit(initialPersonId) : editedSplit;
	const [isOwedToMe, setIsOwedToMe] = useState(true);
	useEffect(() => {
		if (!open || !initialValue) return;
		setAmount(String(initialValue.amount));
		setCurrency(initialValue.currency);
		setDate(initialValue.date?.slice(0, 10) ?? "");
		setDueDate(initialValue.dueDate?.slice(0, 10) ?? "");
		setDescription(initialValue.description ?? "");
		setPersonId(initialValue.personId ?? "");
		setIsOwedToMe(initialValue.isOwedToMe);
	}, [initialValue, open, setDescription]);
	useEffect(() => {
		if (!open || !recovered) return;
		setAmount(String(recovered.amount));
		setCurrency(recovered.currency);
		setDate(recovered.date ?? "");
		setDueDate(recovered.dueDate ?? "");
		setDescription(recovered.description ?? "");
		setDebtSplit(recovered.debtSplit);
		setCreateOwnerId(recovered.ownerId ?? "");
		setIsOwedToMe(recovered.isOwedToMe);
	}, [open, recovered, setDescription]);
	const reset = () => {
		setAmount("");
		setCurrency(null);
		setDate(getLocalDateKey());
		setDueDate("");
		setDescription("");
		setPersonId("");
		setDebtSplit(initialDebtSplit(initialPersonId));
		setCreateOwnerId(initialOwnerId);
		setIsOwedToMe(true);
	};
	useDialogCloseReset(open, reset);
	const handleOpenChange = (nextOpen: boolean) => {
		if (!pending) onOpenChange(nextOpen);
	};
	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const fields = {
			amount: parseMaskedMoney(String(form.get("debt-origin-amount") ?? "")),
			currency,
			date: date || null,
			description: String(form.get("debt-origin-description") ?? description).trim(),
			dueDate: dueDate || undefined,
			isOwedToMe,
		};
		if (props.mode === "create") {
			const draft = { ...fields, debtSplit, ownerId: ownerId || undefined };
			runBackgroundModalAction({
				close: () => onOpenChange(false),
				conflictKey: "debt-create",
				failureMessage: "Não foi possível salvar o lançamento.",
				loadingMessage: "Salvando lançamento...",
				onSuccess: props.onSaved,
				recovery: { kind: "debt-create", payload: draft },
				run: () => props.onSubmit(draft),
				successMessage: "Lançamento adicionado ao saldo.",
			});
			return;
		}
		const draft = {
			...fields,
			ownerId: ownerId || undefined,
			personId: personLocked ? undefined : personId,
		};
		runBackgroundModalAction({
			close: () => onOpenChange(false),
			conflictKey: `debt-event:${props.eventId}`,
			failureMessage: "Não foi possível atualizar lançamento.",
			loadingMessage: "Atualizando lançamento...",
			onSuccess: props.onSaved,
			recovery: { entityId: props.eventId, kind: "debt-edit", payload: draft },
			run: () => props.onSubmit(draft),
			successMessage: "Lançamento atualizado.",
		});
	};
	const hasValidSplit = Boolean(calculateDebtSplit(Number(amount), debtSplit, currency));

	return (
		<Dialog onOpenChange={handleOpenChange} open={open}>
			<DialogContent className="sm:max-w-lg" showCloseButton={!pending}>
				<form className="flex min-h-0 min-w-0 flex-1 flex-col gap-5" onSubmit={submit}>
					<DialogHeader>
						<DialogTitle>{mode === "edit" ? "Editar lançamento" : "Novo lançamento"}</DialogTitle>
						{mode === "edit" ? (
							<DialogDescription>
								A alteração recalcula o saldo dos dois participantes.
							</DialogDescription>
						) : null}
					</DialogHeader>
					<DialogBody>
						<div className="grid grid-cols-2 gap-2">
							<Button
								className="cursor-pointer"
								onClick={() => setIsOwedToMe(true)}
								type="button"
								variant={isOwedToMe ? "default" : "outline"}
							>
								Me devem/Paguei
							</Button>
							<Button
								className="cursor-pointer"
								onClick={() => setIsOwedToMe(false)}
								type="button"
								variant={!isOwedToMe ? "destructive" : "outline"}
							>
								Eu devo/Pagaram
							</Button>
						</div>
						{mode === "edit" ? (
							personLocked ? null : (
								<DebtPersonPicker
									onValueChange={setPersonId}
									ownerId={ownerId || undefined}
									required
									value={personId}
								/>
							)
						) : initialPersonId ? null : (
							<>
								<CreateForField
									kind="DEBT"
									onValueChange={owner => {
										// Each ledger has its own people, so the split starts over.
										setCreateOwnerId(owner);
										setDebtSplit(initialDebtSplit());
									}}
									value={createOwnerId}
								/>
								<DebtSplitEditor
									amount={Number(amount)}
									currencyCode={currency}
									onChange={setDebtSplit}
									ownerId={createOwnerId || undefined}
									showParticipantDescriptions={false}
									value={debtSplit}
								/>
							</>
						)}
						<FormFieldRow>
							<CurrencySelect
								disabled={mode === "edit" || pending}
								onValueChange={setCurrency}
								value={currency}
							/>
							<MoneyField
								currencyCode={currency}
								id="debt-origin-amount"
								label="Valor"
								onValueChange={value => {
									if (value && selectedCurrency === null) setCurrency(currency);
									setAmount(value);
								}}
								required
								value={amount}
							/>
						</FormFieldRow>
						<FormFieldRow>
							<DateField
								autoComplete="off"
								id="debt-origin-date"
								label="Data"
								name="debt-origin-date"
								onValueChange={setDate}
								value={date}
							/>
							<DateField
								autoComplete="off"
								id="debt-origin-due-date"
								label="Vencimento"
								name="debt-origin-due-date"
								onValueChange={setDueDate}
								value={dueDate}
							/>
						</FormFieldRow>
						<FormField
							autoComplete="off"
							id="debt-origin-description"
							label="Motivo"
							name="debt-origin-description"
							onChange={event => setDescription(event.currentTarget.value)}
							placeholder="Ex: Divisão do aluguel"
							type="text"
							value={description}
						/>
					</DialogBody>
					<DialogFooter>
						<Button
							className="cursor-pointer"
							onClick={() => handleOpenChange(false)}
							type="button"
							variant="outline"
						>
							Descartar
						</Button>
						<Button
							className="cursor-pointer"
							disabled={
								pending ||
								Number(amount) <= 0 ||
								(mode === "edit" ? !personId && !personLocked : !hasValidSplit)
							}
							type="submit"
						>
							{pending ? <CatSpinner size={20} /> : null}
							{pending
								? "Salvando..."
								: mode === "edit"
									? "Salvar alterações"
									: "Salvar lançamento"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
