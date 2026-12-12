import { useQuery } from "@tanstack/react-query";
import { creditBookEffects, creditBookPlan } from "@zaimu/finance/credit-book";
import { purchaseStatementDates } from "@zaimu/finance/credit-purchase";
import {
	type InstitutionRefundPolicy,
	institutionRefundPolicy,
	selectRefundInstallments,
} from "@zaimu/finance/credit-refund";
import { currencyScale } from "@zaimu/finance/money";
import { type SyntheticEvent, useState } from "react";
import { LuCheck, LuTrash2, LuUndo2 } from "react-icons/lu";
import { DebtSplitEditor } from "@/components/debts";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateField } from "@/components/ui/DateField";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import {
	glassDangerButton,
	glassDialogBody,
	GlassDialogContent,
	GlassDialogFooter,
	GlassDialogHeader,
	glassPrimaryButton,
	glassSecondaryButton,
} from "@/components/ui/GlassDialog";
import { MoneyField } from "@/components/ui/MoneyField";
import { Skeleton } from "@/components/ui/Skeleton";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import type { CreditPurchase, DebtSplitInput } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import { formatLocalDate, getLocalDateKey } from "@/lib/date";
import { calculateDebtSplit, createEqualDebtSplit, debtSplitError } from "@/lib/debt-split";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { RefundInstallmentOptions } from "./RefundInstallmentOptions";

type RefundMode = "anticipation" | "cancellation" | "credit";

/** Dialog form that applies each institution default; without one the refund starts as credit. */
const DEFAULT_MODES: Record<InstitutionRefundPolicy | "NONE", RefundMode | null> = {
	ANTICIPATE_INSTALLMENTS: "anticipation",
	CANCEL_FUTURE_INSTALLMENTS: "cancellation",
	KEEP_INSTALLMENTS: "credit",
	NONE: null,
};

export function RefundCreditPurchaseDialog({
	onOpenChange,
	onDelete,
	onSubmit,
	open,
	pending,
	purchase,
	refund,
	refundId,
	initialValues,
}: {
	onOpenChange: (open: boolean) => void;
	onDelete?: () => Promise<void>;
	onSubmit: (data: {
		amount?: number;
		date?: string;
		policy?: "KEEP_INSTALLMENTS" | "CANCEL_FUTURE_INSTALLMENTS";
		canceledInstallmentNumbers?: number[];
		anticipate?: boolean;
		debtSplitRule?: DebtSplitInput | null;
	}) => Promise<unknown>;
	open: boolean;
	pending: boolean;
	purchase: CreditPurchase;
	refund?: NonNullable<CreditPurchase["refund"]>;
	refundId?: string;
	initialValues?: {
		amount?: number;
		date?: string;
		canceledInstallmentNumbers?: number[];
		debtSplitRule?: DebtSplitInput | null;
	};
}) {
	const currencyCode = purchase.bookingCurrency ?? "BRL";
	const currency = createCurrencyFormatter(currencyCode);
	const [amount, setAmount] = useState<string | null>(
		initialValues?.amount !== undefined
			? String(initialValues.amount)
			: refund
				? String(refund.amount)
				: null,
	);
	const [date, setDate] = useState<string | null>(
		initialValues?.date ?? refund?.date.slice(0, 10) ?? purchase.refund?.date.slice(0, 10) ?? null,
	);
	const [direction, setDirection] = useState<"FIRST" | "LAST" | null>(null);
	const [mode, setMode] = useState<RefundMode | null>(
		initialValues ? (initialValues.canceledInstallmentNumbers?.length ? "cancellation" : "credit") : null,
	);
	/** `undefined` follows the stored rule; `null` is the proportional split. */
	const [debtRule, setDebtRule] = useState<DebtSplitInput | null | undefined>(initialValues?.debtSplitRule);
	const cardId = purchase.creditCardId;
	const identity = useCacheIdentity();
	const bookQuery = useQuery({
		enabled: open && Boolean(cardId) && Boolean(identity),
		queryFn: () => dataService.creditCards.getBook(cardId!),
		queryKey: queryKeys.creditCards.book(identity!, cardId!),
	});
	const purchaseId = purchase.refundOfPurchaseId ?? purchase.purchaseId ?? purchase.id;
	const bookPurchase = bookQuery.data?.purchases.find(item => item.id === purchaseId);
	const activeRefunds =
		bookQuery.data?.refunds.filter(item => item.purchaseId === purchaseId && !item.deletedAt) ?? [];
	const currentRefund = activeRefunds.find(
		item => item.id === (refundId ?? refund?.id ?? (purchase.isRefund ? purchase.id : undefined)),
	);
	const isEditing = Boolean(refundId || refund || purchase.isRefund);
	const remaining = bookPurchase
		? (bookPurchase.totalAmountCents -
				activeRefunds.reduce((sum, item) => sum + item.amountCents, 0) +
				(currentRefund?.amountCents ?? 0)) /
			currencyScale(currencyCode)
		: (purchase.refundableAmount ?? Math.abs(purchase.totalAmount));
	const purchaseRule = bookPurchase?.debtSplitRule ?? null;
	const storedDebtRule = debtRule === undefined ? (currentRefund?.debtSplitRule ?? null) : debtRule;
	const displayedAmount =
		amount ??
		(currentRefund
			? String(currentRefund.amountCents / currencyScale(currencyCode))
			: purchase.isRefund
				? String(Math.abs(purchase.refund?.amount ?? purchase.totalAmount))
				: "");
	const amountValue = displayedAmount ? Number(displayedAmount) : undefined;
	const effectiveAmount =
		amountValue ?? (currentRefund ? currentRefund.amountCents / currencyScale(currencyCode) : remaining);
	// One person receiving everything keeps following the refund amount when it changes.
	const effectiveDebtRule: DebtSplitInput | null =
		storedDebtRule?.mode === "FIXED" &&
		storedDebtRule.participants.length === 1 &&
		!storedDebtRule.ownerIncluded &&
		!storedDebtRule.remainderDebtPersonId &&
		Number.isFinite(effectiveAmount)
			? {
					...storedDebtRule,
					participants: [{ ...storedDebtRule.participants[0]!, fixedAmount: effectiveAmount }],
				}
			: storedDebtRule;
	const scale = currencyScale(currencyCode);
	const originalDate =
		bookPurchase?.purchaseDate ??
		purchase.originalPurchaseDate?.slice(0, 10) ??
		purchase.purchaseDate.slice(0, 10);
	const displayedDate = date ?? currentRefund?.creditDate ?? "";
	const chosenDate = displayedDate || originalDate;
	const plan = bookQuery.data ? creditBookPlan(bookQuery.data) : null;
	const effects = bookQuery.data ? creditBookEffects(bookQuery.data, "9999-12-31") : [];
	const initialSelection =
		initialValues?.canceledInstallmentNumbers ??
		currentRefund?.canceledInstallmentNumbers ??
		effects.find(effect => effect.refundId === currentRefund?.id)?.canceledInstallmentNumbers ??
		[];
	// A new first full refund with future installments starts from the institution default for
	// its invoice (same as the purchase or later); editing never does.
	const institution = (() => {
		if (isEditing || !bookQuery.data || !plan || !bookPurchase) return null;
		const { card } = bookQuery.data;
		const creditCycle = purchaseStatementDates(card, chosenDate).statementDate;
		const cycles = new Map(plan.statements.map(statement => [statement.id, statement.statementDate]));
		const rows = plan.installments.filter(item => item.purchaseId === purchaseId);
		const anticipable = rows.filter(
			item => !item.isSettled && cycles.get(item.statementId)! > creditCycle,
		);
		const first = rows.find(item => item.number === 1);
		const firstFull =
			!bookQuery.data.refunds.some(item => item.purchaseId === purchaseId) &&
			Math.round(effectiveAmount * scale) === bookPurchase.totalAmountCents;
		const policy =
			firstFull && anticipable.length
				? institutionRefundPolicy(
						card,
						(first && cycles.get(first.statementId)) ?? creditCycle,
						creditCycle,
					)
				: null;
		return { anticipable: anticipable.length, creditCycle, mode: DEFAULT_MODES[policy ?? "NONE"] };
	})();
	const effectiveMode =
		mode ?? (initialSelection.length ? "cancellation" : (institution?.mode ?? "credit"));
	const claimed = new Set(
		effects
			.filter(
				effect =>
					activeRefunds.some(item => item.id === effect.refundId) &&
					effect.refundId !== currentRefund?.id,
			)
			.flatMap(effect => effect.canceledInstallmentNumbers),
	);
	const today = getLocalDateKey();
	// Closed invoices are immutable: only installments already canceled by this refund stay selectable.
	const closedStatementIds = new Set(
		plan?.statements.filter(statement => statement.statementDate <= today).map(statement => statement.id),
	);
	const available =
		plan?.installments.filter(
			item =>
				item.purchaseId === purchaseId &&
				!item.isSettled &&
				!claimed.has(item.number) &&
				(!closedStatementIds.has(item.statementId) || initialSelection.includes(item.number)),
		) ?? [];
	// The institution's "cancel future installments" keeps those up to the refund's own invoice.
	const cancellable =
		!mode && !initialSelection.length && institution?.mode === "cancellation"
			? available.filter(
					item =>
						plan!.statements.find(statement => statement.id === item.statementId)!.statementDate >
						institution.creditCycle,
				)
			: available;
	const effectiveDirection =
		direction ??
		(initialSelection.includes(available[0]?.number ?? 0) &&
		!initialSelection.includes(available.at(-1)?.number ?? 0)
			? "FIRST"
			: "LAST");
	const canceledInstallmentNumbers =
		effectiveMode === "cancellation" && Number.isFinite(effectiveAmount) && effectiveAmount > 0
			? selectRefundInstallments(cancellable, Math.round(effectiveAmount * scale), effectiveDirection)
			: [];
	const canceledCents = cancellable
		.filter(item => canceledInstallmentNumbers.includes(item.number))
		.reduce((sum, item) => sum + item.amountCents, 0);
	const creditCents = Math.round(effectiveAmount * scale) - canceledCents;
	const debtRuleError =
		effectiveDebtRule && Number.isFinite(effectiveAmount) && effectiveAmount > 0
			? (debtSplitError(effectiveAmount, effectiveDebtRule, currencyCode) ??
				(calculateDebtSplit(effectiveAmount, effectiveDebtRule, currencyCode)?.participants.some(
					participant =>
						!purchaseRule?.participants.some(p => p.debtPersonId === participant.debtPersonId),
				)
					? "Escolha apenas pessoas que dividiram a compra."
					: null))
			: null;
	const toggleDebtRule = (checked: boolean) => {
		if (!checked) return setDebtRule(null);
		// Default: the whole refund belongs to the first person of the purchase split.
		const first = purchaseRule?.participants[0]?.debtPersonId;
		setDebtRule(
			createEqualDebtSplit(
				"FIXED",
				first ? [{ debtPersonId: first }] : [],
				false,
				effectiveAmount,
				undefined,
				currencyCode,
			),
		);
	};

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		try {
			await onSubmit(
				effectiveMode === "anticipation"
					? {
							amount: effectiveAmount,
							anticipate: true,
							date: chosenDate,
							debtSplitRule: effectiveDebtRule,
						}
					: {
							amount: effectiveAmount,
							canceledInstallmentNumbers,
							date: chosenDate,
							debtSplitRule: effectiveDebtRule,
						},
			);
			onOpenChange(false);
		} catch {
			/* Mutation owner displays the error; preserve fields for correction. */
		}
	};

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<GlassDialogContent>
				<GlassDialogHeader
					description={
						bookQuery.isPending
							? "Carregando saldo da compra..."
							: bookQuery.isError
								? "Não foi possível carregar a compra. Tente novamente."
								: `Saldo da compra: ${currency.format(remaining)}. Selecione a forma do reembolso.`
					}
					icon={<LuUndo2 aria-hidden="true" className="size-[18px]" />}
					title={isEditing ? "Editar reembolso" : "Registrar reembolso"}
				/>
				<form className="flex min-h-0 min-w-0 flex-1 flex-col" onSubmit={submit}>
					<DialogBody className="m-0 min-h-0 flex-1">
						<div className={glassDialogBody}>
							{bookQuery.isPending ? (
								<div className="space-y-5">
									<Skeleton className="h-16 rounded-xl" />
									<Skeleton className="h-16 rounded-xl" />
									<Skeleton className="h-28 rounded-xl" />
								</div>
							) : bookQuery.isError ? (
								<p className="text-destructive text-sm" role="alert">
									Não foi possível carregar a compra. Feche e tente novamente.
								</p>
							) : (
								<>
									<MoneyField
										currencyCode={currencyCode}
										id="credit-purchase-refund-amount"
										label="Valor do reembolso"
										onValueChange={setAmount}
										value={displayedAmount}
									/>
									<div className="space-y-1">
										<CustomSelect
											label="Forma do reembolso"
											onValueChange={value => setMode(value as RefundMode)}
											options={[
												{ label: "Crédito na fatura", value: "credit" },
												{ label: "Cancelar parcelas", value: "cancellation" },
												...(isEditing
													? []
													: [
															{
																label: "Antecipar parcelas e creditar",
																value: "anticipation",
															},
														]),
											]}
											placeholder="Selecione a forma"
											sortOptions={false}
											value={effectiveMode}
											variant="glass"
										/>
										{!mode && institution?.mode && effectiveMode === institution.mode ? (
											<p className="text-muted-foreground text-xs">
												Padrão da instituição para este reembolso.
											</p>
										) : null}
									</div>
									{effectiveMode === "anticipation" ? (
										<p className="text-muted-foreground text-sm">
											{institution?.anticipable
												? `${institution.anticipable} ${institution.anticipable === 1 ? "parcela em aberto será antecipada" : "parcelas em aberto serão antecipadas"} para a fatura do reembolso, que credita ${currency.format(effectiveAmount).replace(/\s/gu, "")}.`
												: `Nenhuma parcela em aberto para antecipar; ${currency.format(effectiveAmount).replace(/\s/gu, "")} será creditado na fatura.`}
										</p>
									) : null}
									{effectiveMode === "cancellation" ? (
										<RefundInstallmentOptions
											credit={currency
												.format(Math.max(0, creditCents) / scale)
												.replace(/\s/gu, "")}
											direction={effectiveDirection}
											installments={cancellable.map(item => ({
												dueDate: plan!.statements.find(
													statement => statement.id === item.statementId,
												)!.dueDate,
												...item,
												statementDate: plan!.statements.find(
													statement => statement.id === item.statementId,
												)!.statementDate,
											}))}
											onDirectionChange={setDirection}
											selected={canceledInstallmentNumbers}
										/>
									) : null}
									{effectiveMode === "credit" ? (
										<p className="text-muted-foreground text-sm">
											Crédito excedente:{" "}
											{currency
												.format(Math.max(0, creditCents) / scale)
												.replace(/\s/gu, "")}
										</p>
									) : null}
									{creditCents < 0 ? (
										<p className="text-destructive text-sm" role="alert">
											As parcelas selecionadas excedem o valor do reembolso.
										</p>
									) : null}
									{purchaseRule ? (
										<div className="space-y-3">
											<CheckboxField
												checkboxProps={{
													checked: Boolean(effectiveDebtRule),
													id: "credit-purchase-refund-debt",
													onCheckedChange: checked =>
														toggleDebtRule(checked === true),
												}}
											>
												<span>Reembolso de pessoas específicas</span>
											</CheckboxField>
											{effectiveDebtRule ? (
												<DebtSplitEditor
													amount={effectiveAmount}
													currencyCode={currencyCode}
													onChange={setDebtRule}
													value={effectiveDebtRule}
												/>
											) : (
												<p className="text-muted-foreground text-xs">
													Sem seleção, o reembolso abate as dívidas
													proporcionalmente à parte de cada pessoa.
												</p>
											)}
											{debtRuleError ? (
												<p className="text-destructive text-sm" role="alert">
													{debtRuleError}
												</p>
											) : null}
										</div>
									) : null}
									<div className="min-w-0 space-y-2">
										<DateField
											autoComplete="off"
											id="credit-purchase-refund-date"
											label="Data do reembolso"
											name="credit-purchase-refund-date"
											onValueChange={setDate}
											value={displayedDate}
										/>
										{!displayedDate && creditCents > 0 ? (
											<p className="text-sm text-amber-600" role="status">
												Sem data informada, o crédito de{" "}
												{currency.format(creditCents / scale)} será lançado em{" "}
												{formatLocalDate(originalDate)}, data da compra original.
											</p>
										) : null}
									</div>
								</>
							)}
						</div>
					</DialogBody>
					<GlassDialogFooter>
						<Button
							className={glassSecondaryButton}
							onClick={() => onOpenChange(false)}
							type="button"
							variant="outline"
						>
							Descartar
						</Button>
						{isEditing && onDelete ? (
							<ConfirmActionButton
								aria-label="Excluir reembolso"
								className={glassDangerButton}
								confirmation="Excluir este reembolso permanentemente?"
								disabled={pending}
								onConfirm={onDelete}
								type="button"
								variant="destructive"
							>
								<LuTrash2 aria-hidden="true" className="size-4" />
								Excluir
							</ConfirmActionButton>
						) : null}
						<Button
							className={glassPrimaryButton}
							disabled={
								pending ||
								bookQuery.isPending ||
								bookQuery.isError ||
								!Number.isFinite(effectiveAmount) ||
								effectiveAmount <= 0 ||
								creditCents < 0 ||
								Boolean(debtRuleError) ||
								(effectiveMode === "cancellation" && cancellable.length === 0)
							}
							type="submit"
						>
							{pending ? (
								<CatSpinner size={20} />
							) : (
								<LuCheck aria-hidden="true" className="size-4" />
							)}
							{pending ? "Salvando..." : isEditing ? "Salvar reembolso" : "Registrar reembolso"}
						</Button>
					</GlassDialogFooter>
				</form>
			</GlassDialogContent>
		</Dialog>
	);
}
