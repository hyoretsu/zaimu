import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { RecurrenceMovement, RecurrenceUnit } from "@zaimu/finance/recurrence";
import { useEffect, useRef, useState } from "react";
import type { IconType } from "react-icons";
import {
	LuArrowDown,
	LuArrowLeftRight,
	LuArrowUp,
	LuCalendarRange,
	LuCreditCard,
	LuPencil,
	LuReceiptText,
	LuRepeat2,
	LuSlidersHorizontal,
} from "react-icons/lu";
import { AiEntryField } from "@/components/ai/AiEntryField";
import { CurrencySelect } from "@/components/currency/CurrencySelect";
import { CreateForField, rowsOwnedBy } from "@/components/sharing";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import { FormFieldRow } from "@/components/ui/FormFieldRow";
import {
	glassDialogBody,
	GlassDialogContent,
	GlassDialogFooter,
	GlassDialogHeader,
	glassPrimaryButton,
	glassSecondaryButton,
} from "@/components/ui/GlassDialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { useBackgroundModalRecovery } from "@/hooks/use-background-modal-recovery";
import { useDialogCloseReset } from "@/hooks/use-dialog-close-reset";
import { primaryCurrency } from "@/lib/account-assets";
import {
	type AiEntryCandidate,
	type AiEntrySlot,
	type AiEntryValues,
	debtPersonIndex,
	setDebtParticipant,
} from "@/lib/ai-entry";
import type { DebtSplitInput } from "@/lib/api";
import { runBackgroundModalAction } from "@/lib/background-modal-actions";
import { dataService } from "@/lib/dataService";
import { getLocalDateKey } from "@/lib/date";
import { debtSplitToInput } from "@/lib/debt-split";
import { parseMaskedMoney } from "@/lib/masked-money";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import type { Recurrence, RecurrenceInput } from "@/lib/recurrence";
import { type RecurringSaveRecovery, saveRecurrenceWithReplay } from "@/lib/recurrence-save";
import { validateRecurrenceInput } from "@/lib/recurrence-validation";
import { useCurrencyStore } from "@/stores/currency";
import { DebouncedFormField } from "./DebouncedFormField";
import { DebouncedMoneyField } from "./DebouncedMoneyField";
import { normalizeRecurrenceStartDate } from "./recurrence-dates";
import { RecurrenceAccountFields } from "./RecurrenceAccountFields";
import { RecurrenceNumberField } from "./RecurrenceNumberField";
import { RecurrenceOptionalFields } from "./RecurrenceOptionalFields";
import { RecurrenceScheduleFields } from "./RecurrenceScheduleFields";
import { RecurrenceSegmented } from "./RecurrenceSegmented";
import type { RecurringListItemData } from "./types";
import { movementLabels, type UnifiedRecurringDraft } from "./unified-types";

const initialDraft = (recurrence?: Recurrence, currency = "BRL"): UnifiedRecurringDraft => ({
	amount: recurrence ? String(recurrence.amount) : "",
	creditCardId: recurrence?.creditCardId ?? "",
	currency: recurrence?.currency ?? currency,
	currencyExplicit: Boolean(recurrence),
	dayOfMonth: String(
		recurrence?.dayOfMonth ?? Number((recurrence?.startDate ?? getLocalDateKey()).slice(8, 10)),
	),
	dayOfWeek: recurrence?.dayOfWeek == null ? "default" : String(recurrence.dayOfWeek),
	destinationFinancialAccountId: recurrence?.destinationFinancialAccountId ?? "",
	endDate: recurrence?.endDate ?? "",
	installments: String(recurrence?.installments ?? 1),
	interval: String(recurrence?.interval ?? 1),
	movement: recurrence?.movement ?? "EXPENSE",
	name: recurrence?.name ?? "",
	originFinancialAccountId: recurrence?.originFinancialAccountId ?? "",
	ownerId: "",
	startDate: normalizeRecurrenceStartDate(
		recurrence?.unit ?? "MONTH",
		recurrence?.startDate ?? getLocalDateKey(),
	),
	storeName: recurrence?.storeName ?? "",
	tags: recurrence?.tags ?? [],
	unit: recurrence?.unit ?? "MONTH",
});
const movementIcons: Record<RecurrenceMovement, IconType> = {
	CARD_PAYMENT: LuReceiptText,
	CARD_PURCHASE: LuCreditCard,
	EXPENSE: LuArrowUp,
	INCOME: LuArrowDown,
	TRANSFER: LuArrowLeftRight,
};
const movementOrder: RecurrenceMovement[] = [
	"INCOME",
	"EXPENSE",
	"CARD_PURCHASE",
	"TRANSFER",
	"CARD_PAYMENT",
];

/** Small heading that opens a group of the form ("Agenda", "Opcional"). */
function FormSection({ icon: Icon, title }: { icon: IconType; title: string }) {
	return (
		<div className="mt-1 flex items-center gap-2">
			<Icon aria-hidden="true" className="size-3.5 text-[oklch(0.8_0.13_285)]" />
			<p className="m-0 text-[13px] font-bold text-[#f4f4f8]">{title}</p>
			<span aria-hidden="true" className="h-px flex-1 bg-white/7" />
		</div>
	);
}
type RecurringRecovery = RecurringSaveRecovery<UnifiedRecurringDraft, DebtSplitInput>;
export function CreateRecurringDialog({
	open,
	onOpenChange,
	item,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	item?: RecurringListItemData;
}) {
	const recurrence = item?.recurrence;
	const identity = useCacheIdentity();
	const effectiveCurrency = useCurrencyStore(state => state.currency);
	const queryClient = useQueryClient();
	const [draft, setDraft] = useState(() => initialDraft(recurrence, effectiveCurrency));
	const [debtSplit, setDebtSplit] = useState<DebtSplitInput>(() => debtSplitToInput(recurrence?.debtSplit));
	const [debtEnabled, setDebtEnabled] = useState(Boolean(recurrence?.debtSplit));
	const [addPast, setAddPast] = useState(false);
	const [validationError, setValidationError] = useState<string>();
	const [completedWrite, setCompletedWrite] = useState(false);
	const [resumeId, setResumeId] = useState<string>();
	// A recovered edit may be taken by the always-mounted create dialog, which has no recurrence of its own.
	const [resumeRecurrenceId, setResumeRecurrenceId] = useState<string>();
	const [recoveryId, setRecoveryId] = useState<string>();
	const accounts = useQuery({
		enabled: identity !== null && open,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const primaryInitialized = useRef(false);
	const amountEntered = useRef(false);
	useEffect(() => {
		if (!open) {
			primaryInitialized.current = false;
			return;
		}
		if (!accounts.data || primaryInitialized.current || recurrence) return;
		primaryInitialized.current = true;
		const primary = rowsOwnedBy(accounts.data, "").find(
			account => account.isPrimary && ["CHECKING", "CASH"].includes(account.type),
		);
		if (primary)
			setDraft(current =>
				current.movement === "EXPENSE" && !current.originFinancialAccountId
					? {
							...current,
							currency:
								current.amount || amountEntered.current || current.currencyExplicit
									? current.currency
									: (primaryCurrency(primary) ?? "BRL"),
							originFinancialAccountId: primary.id,
						}
					: current,
			);
	}, [open, accounts.data, recurrence]);
	useEffect(() => {
		if (!open || recurrence) return;
		setDraft(current =>
			current.amount ||
			amountEntered.current ||
			current.currencyExplicit ||
			current.originFinancialAccountId ||
			current.destinationFinancialAccountId ||
			current.creditCardId ||
			current.currency === effectiveCurrency
				? current
				: { ...current, currency: effectiveCurrency },
		);
	}, [open, recurrence, effectiveCurrency]);
	useDialogCloseReset(open, () => {
		amountEntered.current = false;
		setValidationError(undefined);
		setDraft(initialDraft(recurrence, effectiveCurrency));
		setDebtSplit(debtSplitToInput(recurrence?.debtSplit));
		setDebtEnabled(Boolean(recurrence?.debtSplit));
		setAddPast(false);
		setResumeId(undefined);
		setResumeRecurrenceId(undefined);
		setRecoveryId(undefined);
		setCompletedWrite(false);
	});
	useBackgroundModalRecovery<RecurringRecovery>("recurrence-save", entry => {
		setRecoveryId(entry.id);
		setDraft(entry.payload.draft);
		setDebtSplit(entry.payload.debtSplit);
		setDebtEnabled(entry.payload.debtEnabled);
		setAddPast(entry.payload.addPast);
		setResumeId(entry.payload.savedId);
		setResumeRecurrenceId(entry.payload.recurrenceId);
		setCompletedWrite(entry.payload.completedWrite);
		onOpenChange(true);
	});
	const set = <K extends keyof UnifiedRecurringDraft>(key: K, value: UnifiedRecurringDraft[K]) =>
		setDraft(current => {
			const next = { ...current, [key]: value };

			return key === "startDate" || key === "unit"
				? { ...next, startDate: normalizeRecurrenceStartDate(next.unit, next.startDate) }
				: next;
		});
	// "Descrever com IA" only pre-fills the form; the recurrence is saved by the normal submit.
	const applyAiEntry = (values: AiEntryValues) => {
		if (values.amount) amountEntered.current = true;
		const movement: RecurrenceMovement =
			values.kind === "RECURRENCE"
				? values.creditCardId
					? "CARD_PURCHASE"
					: values.accountId && values.destinationAccountId
						? "TRANSFER"
						: draft.movement
				: values.kind;
		setDraft(current => {
			const changed = movement !== current.movement;
			const unit = values.recurrence?.unit ?? current.unit;
			const date = values.date || current.startDate;
			const next: UnifiedRecurringDraft = {
				...current,
				amount: values.amount || current.amount,
				creditCardId: changed ? "" : current.creditCardId,
				currency: values.currency ?? current.currency,
				currencyExplicit: values.currency ? true : current.currencyExplicit,
				dayOfMonth: ["MONTH", "YEAR"].includes(unit)
					? String(Number(date.slice(8, 10)))
					: current.dayOfMonth,
				destinationFinancialAccountId: changed ? "" : current.destinationFinancialAccountId,
				installments: values.installments
					? String(Math.min(values.installments, 48))
					: current.installments,
				interval: values.recurrence ? String(values.recurrence.interval) : current.interval,
				movement,
				name: values.description || current.name,
				originFinancialAccountId: changed ? "" : current.originFinancialAccountId,
				startDate: normalizeRecurrenceStartDate(unit, date),
				tags: values.tags.length > 0 ? values.tags : current.tags,
				unit,
			};
			if (movement === "INCOME") {
				if (values.accountId) next.destinationFinancialAccountId = values.accountId;
			} else if (values.accountId) next.originFinancialAccountId = values.accountId;
			if (movement === "TRANSFER" && values.destinationAccountId)
				next.destinationFinancialAccountId = values.destinationAccountId;
			if (movement === "CARD_PURCHASE" && values.creditCardId) next.creditCardId = values.creditCardId;
			return next;
		});
		if (values.debtSplit && !["TRANSFER", "CARD_PAYMENT"].includes(movement)) {
			setDebtEnabled(true);
			setDebtSplit(values.debtSplit);
		}
	};
	const pickAiCandidate = (slot: AiEntrySlot, candidate: AiEntryCandidate) => {
		const personIndex = debtPersonIndex(slot);
		if (personIndex !== null) {
			setDebtSplit(current => setDebtParticipant(current, personIndex, candidate.id));
			return;
		}
		if (slot === "card") {
			const cardId = accounts.data?.find(account => account.id === candidate.id)?.creditCard?.id;
			if (cardId) set("creditCardId", cardId);
			return;
		}
		set(
			slot === "destinationAccount" || draft.movement === "INCOME"
				? "destinationFinancialAccountId"
				: "originFinancialAccountId",
			candidate.id,
		);
	};
	const debtAllowed = !["TRANSFER", "CARD_PAYMENT"].includes(draft.movement);
	const creating = !recurrence && !resumeRecurrenceId;
	const save = (recovery: RecurringRecovery) =>
		runBackgroundModalAction({
			cache: { client: queryClient, operations: ["recurring"] },
			close: () => onOpenChange(false),
			conflictKey: `recurrence:${recurrence?.id ?? recovery.recurrenceId ?? recovery.savedId ?? "new"}`,
			failureMessage: "Não foi possível salvar a recorrência.",
			loadingMessage: recovery.completedWrite ? "Recompondo ocorrências..." : "Salvando recorrência...",
			recovery: {
				entityId: recurrence?.id ?? recovery.recurrenceId ?? recovery.savedId,
				kind: "recurrence-save",
				payload: recovery,
			},
			recoveryId,
			run: () =>
				saveRecurrenceWithReplay(
					recovery,
					recurrence?.id,
					dataService.recurrences,
					getLocalDateKey(),
				),
			successMessage:
				(recurrence ?? recovery.recurrenceId) ? "Recorrência atualizada." : "Recorrência criada.",
		});
	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<GlassDialogContent width={680}>
				<GlassDialogHeader
					description="Agende recebimentos, pagamentos, compras ou transferências."
					icon={
						recurrence ? (
							<LuPencil className="size-[18px]" />
						) : (
							<LuRepeat2 className="size-[18px]" />
						)
					}
					title={recurrence ? "Editar recorrência" : "Adicionar recorrência"}
				/>
				{accounts.isPending ? (
					<DialogBody className="m-0 min-h-0 flex-1">
						<div aria-busy="true" className={glassDialogBody} role="status">
							<div className="flex items-center gap-3 text-[13.5px] font-semibold text-[#a3a3b4]">
								<CatSpinner size={36} />
								Carregando contas…
							</div>
							<div className="grid gap-4 sm:grid-cols-2">
								{[1, 2, 3, 4, 5, 6].map(key => (
									<Skeleton className="h-[68px] rounded-[12px]" key={key} />
								))}
							</div>
						</div>
					</DialogBody>
				) : accounts.isError ? (
					<DialogBody className="m-0 min-h-0 flex-1">
						<div className={glassDialogBody}>
							<p className="m-0 text-sm text-[#fecdd3]" role="alert">
								Não foi possível carregar contas.
							</p>
						</div>
					</DialogBody>
				) : (
					<form
						className="flex min-h-0 min-w-0 flex-1 flex-col"
						onInputCapture={event => {
							if (
								event.target instanceof HTMLInputElement &&
								event.target.name === "recurrence-amount"
							)
								amountEntered.current = true;
						}}
						onSubmit={event => {
							event.preventDefault();
							const fields = new FormData(event.currentTarget);
							const amountText = String(fields.get("recurrence-amount") ?? draft.amount);
							const amount = parseMaskedMoney(amountText);
							const input = {
								amount,
								creditCardId: ["CARD_PURCHASE", "CARD_PAYMENT"].includes(draft.movement)
									? draft.creditCardId || null
									: null,
								currency: draft.currency,
								dayOfMonth: ["MONTH", "YEAR"].includes(draft.unit)
									? Number(fields.get("recurrence-day") ?? draft.dayOfMonth)
									: null,
								dayOfWeek:
									draft.unit === "WEEK" && draft.dayOfWeek !== "default"
										? Number(draft.dayOfWeek)
										: null,
								debtSplit: debtAllowed && debtEnabled ? debtSplit : null,
								destinationFinancialAccountId: ["INCOME", "TRANSFER"].includes(draft.movement)
									? draft.destinationFinancialAccountId || null
									: null,
								endDate: draft.endDate || null,
								...(creating && draft.ownerId ? { ownerId: draft.ownerId } : {}),
								installments:
									draft.movement === "CARD_PURCHASE"
										? Number(fields.get("recurrence-installments") ?? draft.installments)
										: 1,
								interval: Number(fields.get("recurrence-interval") ?? draft.interval),
								isActive: recurrence?.isActive ?? true,
								movement: draft.movement,
								name: String(fields.get("recurrence-name") ?? draft.name).trim(),
								originFinancialAccountId: ["EXPENSE", "TRANSFER", "CARD_PAYMENT"].includes(
									draft.movement,
								)
									? draft.originFinancialAccountId || null
									: null,
								startDate: draft.startDate,
								storeName: draft.storeName || null,
								tags: draft.tags,
								unit: draft.unit as RecurrenceUnit,
							} satisfies RecurrenceInput;
							if (!completedWrite) {
								try {
									validateRecurrenceInput(input);
								} catch (error) {
									setValidationError(
										error instanceof Error
											? error.message
											: "Revise os campos obrigatórios.",
									);
									return;
								}
							}
							setValidationError(undefined);
							const submittedDraft = {
								...draft,
								amount: String(amount),
								dayOfMonth: String(fields.get("recurrence-day") ?? draft.dayOfMonth),
								installments: String(
									fields.get("recurrence-installments") ?? draft.installments,
								),
								interval: String(fields.get("recurrence-interval") ?? draft.interval),
								name: String(fields.get("recurrence-name") ?? draft.name),
							};
							save({
								addPast,
								completedWrite,
								debtEnabled,
								debtSplit,
								draft: submittedDraft,
								input,
								recurrenceId: recurrence?.id ?? resumeRecurrenceId,
								savedId: resumeId,
							});
						}}
					>
						<DialogBody className="m-0 min-h-0 flex-1">
							<div className={glassDialogBody}>
								{creating && (
									<div className="flex flex-col gap-2 rounded-2xl border border-[oklch(0.7_0.18_285/.25)] bg-[oklch(0.55_0.2_285/.08)] p-3.5">
										<AiEntryField
											accepts={[
												"CARD_PURCHASE",
												"EXPENSE",
												"INCOME",
												"RECURRENCE",
												"TRANSFER",
											]}
											onApply={applyAiEntry}
											onPick={pickAiCandidate}
										/>
										<p className="m-0 text-xs text-[#8b8b9e]">
											Só preenche o formulário. A recorrência é salva quando você clicar
											em Salvar.
										</p>
									</div>
								)}
								{validationError && (
									<p
										className="m-0 rounded-[12px] border border-[rgba(251,113,133,.35)] bg-[rgba(251,113,133,.1)] px-3 py-2.5 text-sm text-[#fecdd3]"
										role="alert"
									>
										{validationError}
									</p>
								)}
								<fieldset className="flex min-w-0 flex-col gap-4" disabled={completedWrite}>
									{creating && (
										<CreateForField
											disabled={completedWrite}
											kind="RECURRENCE"
											onValueChange={ownerId =>
												setDraft(current =>
													(current.ownerId ?? "") === ownerId
														? current
														: {
																...current,
																creditCardId: "",
																destinationFinancialAccountId: "",
																originFinancialAccountId: "",
																ownerId,
															},
												)
											}
											value={draft.ownerId ?? ""}
										/>
									)}
									<DebouncedFormField
										id="recurrence-name"
										label="Descrição"
										name="recurrence-name"
										onValueChange={value => set("name", value)}
										placeholder="Ex: Recebimento de dívida"
										required
										value={draft.name}
									/>
									<FormFieldRow>
										<CurrencySelect
											label="Moeda da recorrência"
											onValueChange={value =>
												setDraft(current => ({
													...current,
													currency: value,
													currencyExplicit: true,
												}))
											}
											value={draft.currency}
										/>
										<DebouncedMoneyField
											currencyCode={draft.currency}
											id="recurrence-amount"
											label={
												draft.movement === "CARD_PURCHASE"
													? "Valor total por compra"
													: "Valor por ocorrência"
											}
											name="recurrence-amount"
											onValueChange={value => set("amount", value)}
											required
											value={draft.amount}
										/>
									</FormFieldRow>
									<RecurrenceSegmented
										className="max-sm:grid max-sm:grid-cols-2"
										disabled={completedWrite}
										label="Movimentação"
										onValueChange={value =>
											setDraft(current => ({
												...current,
												creditCardId: "",
												destinationFinancialAccountId: "",
												movement: value,
												originFinancialAccountId: "",
											}))
										}
										options={movementOrder
											// Card payments are kept only for records that already have them.
											.filter(
												value =>
													value !== "CARD_PAYMENT" ||
													draft.movement === "CARD_PAYMENT",
											)
											.map(value => ({
												icon: movementIcons[value],
												label: movementLabels[value],
												value,
											}))}
										required
										value={draft.movement}
									/>

									<RecurrenceAccountFields
										accounts={accounts.data ?? []}
										disabled={completedWrite}
										draft={draft}
										ownerId={creating ? (draft.ownerId ?? "") : undefined}
										set={set}
									/>
									{draft.movement === "CARD_PURCHASE" && (
										<div className="space-y-2">
											<RecurrenceNumberField
												label="Número de parcelas"
												name="recurrence-installments"
												onChange={value => set("installments", value)}
												placeholder="12"
												value={draft.installments}
											/>
											<p className="m-0 text-[12.5px] leading-[1.45] text-pretty text-[#8b8b9e]">
												Cada ocorrência gera uma nova compra pelo valor total,
												dividida em parcelas mensais. Use 1 para pagamento à vista.
											</p>
										</div>
									)}
									<FormSection icon={LuCalendarRange} title="Agenda" />
									<RecurrenceScheduleFields
										disabled={completedWrite}
										draft={draft}
										set={set}
									/>
									<FormSection icon={LuSlidersHorizontal} title="Opcional" />
									<RecurrenceOptionalFields
										debtEnabled={debtEnabled}
										debtSplit={debtSplit}
										disabled={completedWrite}
										draft={draft}
										set={set}
										setDebtEnabled={setDebtEnabled}
										setDebtSplit={setDebtSplit}
									/>
									{draft.startDate < getLocalDateKey() && (
										<CheckboxField
											checkboxProps={{
												checked: addPast,
												onCheckedChange: checked => setAddPast(checked === true),
											}}
										>
											Recompor ocorrências passadas inexistentes
										</CheckboxField>
									)}
								</fieldset>
								{completedWrite && (
									<p className="m-0 text-sm text-[#a3a3b4]" role="status">
										Recorrência salva. Este envio retoma apenas a recomposição pendente.
									</p>
								)}
							</div>
						</DialogBody>
						<GlassDialogFooter>
							<button
								className={glassSecondaryButton}
								onClick={() => onOpenChange(false)}
								type="button"
							>
								Descartar
							</button>
							<button className={glassPrimaryButton} type="submit">
								{completedWrite ? "Retomar recomposição" : "Salvar"}
							</button>
						</GlassDialogFooter>
					</form>
				)}
			</GlassDialogContent>
		</Dialog>
	);
}
