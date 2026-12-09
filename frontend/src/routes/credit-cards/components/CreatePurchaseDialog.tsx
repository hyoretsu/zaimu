import { useQuery } from "@tanstack/react-query";
import { roundMoney } from "@zaimu/finance/money";
import { type SyntheticEvent, useEffect, useRef, useState } from "react";
import { AiEntryField } from "@/components/ai/AiEntryField";
import {
	PurchaseFormLayout,
	PurchaseStatementField,
	PurchaseTargetAmountField,
} from "@/components/credit-card-purchases";
import { CurrencySelect, FinancialFeeFields } from "@/components/currency";
import { DebtSplitEditor } from "@/components/debts";
import { RecurrenceLinkField } from "@/components/recurrences";
import { ownerKey, useOwnerLabel } from "@/components/sharing";
import { StorePicker } from "@/components/stores";
import { TagPicker } from "@/components/tags";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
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
import { MoneyField } from "@/components/ui/MoneyField";
import { TimeField } from "@/components/ui/TimeField";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useDialogCloseReset } from "@/hooks/use-dialog-close-reset";
import { usePurchaseStatementChoices } from "@/hooks/use-purchase-statement-choices";
import {
	type AiEntryCandidate,
	type AiEntrySlot,
	type AiEntryValues,
	debtPersonIndex,
	setDebtParticipant,
} from "@/lib/ai-entry";
import type { CreditCard, DebtSplitInput, FinancialFee } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { dataService } from "@/lib/dataService";
import { getCurrentLocalTime, getLocalDateKey } from "@/lib/date";
import { calculateDebtSplit } from "@/lib/debt-split";
import { runDialogSave } from "@/lib/dialog-save";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { resolvePurchaseStatement } from "@/lib/purchase-statement-choices";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import type { RecurrenceLinkChange } from "@/lib/recurrence-link";
import { useCurrencyStore } from "@/stores/currency";

interface PurchaseDraft {
	isStatementCharge?: boolean;
	debtSplit?: DebtSplitInput;
	description: string;
	currency?: string;
	fees?: FinancialFee[];
	feeAmount?: number;
	feeDescription?: string;
	storeName?: string;
	installments?: number;
	matchDebtEventId?: string;
	purchaseDate: string;
	recurrenceId?: string;
	recurrenceOccurrenceDate?: string;
	statementDate?: string | null;
	targetAmount?: number | null;
	time?: string | null;
	tags?: string[];
	totalAmount: number;
}

export function CreatePurchaseDialog({
	cards,
	cardsError = false,
	cardsLoading = false,
	initialCardId,
	onOpenChange,
	onRetryCards,
	onSubmit,
	open,
	pending,
}: {
	cards: CreditCard[];
	cardsError?: boolean;
	cardsLoading?: boolean;
	initialCardId?: string;
	onOpenChange: (open: boolean) => void;
	onRetryCards?: () => void;
	onSubmit: (cardId: string, draft: PurchaseDraft) => Promise<void>;
	open: boolean;
	pending: boolean;
}) {
	const [description, setDescription] = useDebouncedInput("", () => undefined);
	const [debtSplit, setDebtSplit] = useState<DebtSplitInput>({
		mode: "SHARES",
		ownerShares: null,
		participants: [{ debtPersonId: "", shares: 1 }],
	});
	const [isStatementCharge, setIsStatementCharge] = useState(false);
	const [isDebt, setIsDebt] = useState(false);
	const [amount, setAmount] = useState("");
	const [targetAmount, setTargetAmount] = useState("");
	const effectiveCurrency = useCurrencyStore(state => state.currency);
	const [selectedCurrency, setCurrencyCode] = useState<string | null>(null);
	const [fees, setFees] = useState<FinancialFee[]>([]);

	const [count, setCount] = useDebouncedInput("1", () => undefined);
	const [date, setDate] = useState(getLocalDateKey);
	const [statementDate, setStatementDate] = useState<string | null>(null);
	const [time, setTime] = useState(getCurrentLocalTime());
	useEffect(() => {
		if (!open) return;
		setTime(getCurrentLocalTime());
	}, [open]);
	const [tags, setTags] = useState<string[]>([]);
	const [storeName, setStoreName] = useState("");
	const [recurrenceChange, setRecurrenceChange] = useState<RecurrenceLinkChange>(undefined);
	const [cardId, setCardId] = useState(initialCardId ?? "");
	const writableCards = cards.filter(card => card.access !== "VIEW");
	const ownerLabel = useOwnerLabel();
	const cardLabel = (card: CreditCard) => ownerLabel(getCreditCardDisplayName(card), card);
	const purchaseCard = cards.find(card => card.id === cardId);
	const statementOptions = usePurchaseStatementChoices(purchaseCard, date);
	const cardCurrency = purchaseCard?.currency ?? effectiveCurrency;
	const currencyCode = selectedCurrency ?? cardCurrency;
	const isForeignCurrency = currencyCode !== cardCurrency;
	const currency = createCurrencyFormatter(currencyCode);
	const cardFormatter = createCurrencyFormatter(cardCurrency);
	useEffect(() => {
		if (open && initialCardId) setCardId(initialCardId);
	}, [open, initialCardId]);
	const identity = useCacheIdentity();
	const accountsQuery = useQuery({
		enabled: identity !== null && open,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const defaultCardApplied = useRef(false);
	useEffect(() => {
		if (!open) {
			defaultCardApplied.current = false;
			return;
		}
		if (defaultCardApplied.current || !accountsQuery.data || cards.length === 0) return;
		defaultCardApplied.current = true;
		// The default card is the actor's own preference; shared owners' defaults never apply here.
		const defaultAccountId = accountsQuery.data.find(
			candidate => candidate.isDefaultCard && candidate.type === "CREDIT_CARD" && !candidate.isHidden,
		)?.id;
		const defaultCard = writableCards.find(card => card.financialAccountId === defaultAccountId);
		if (defaultCard) setCardId(current => current || defaultCard.id);
	}, [open, accountsQuery.data, cards]);
	const purchaseAmount = Number(amount || 0);
	const total = purchaseAmount;
	const feesTotal = roundMoney(
		fees.reduce((sum, fee) => sum + (Number(fee.amount) || 0), 0),
		cardCurrency,
	);
	const parsedTargetAmount = isForeignCurrency && targetAmount.trim() !== "" ? Number(targetAmount) : null;
	const hasValidTargetAmount =
		parsedTargetAmount !== null && Number.isFinite(parsedTargetAmount) && parsedTargetAmount > 0;
	const targetAmountInvalid = parsedTargetAmount !== null && !hasValidTargetAmount;
	const bookedTotal = isForeignCurrency
		? hasValidTargetAmount
			? roundMoney(parsedTargetAmount + feesTotal, cardCurrency)
			: null
		: roundMoney(total + feesTotal, cardCurrency);
	const debtCurrency = isForeignCurrency && !hasValidTargetAmount ? currencyCode : cardCurrency;
	const debtAmount = bookedTotal ?? total;
	const installmentCount = isStatementCharge ? 1 : Number.parseInt(count, 10);
	const installmentValue = (bookedTotal ?? total) / (installmentCount || 1);
	const reset = () => {
		setDescription("");
		setDebtSplit({ mode: "SHARES", ownerShares: null, participants: [{ debtPersonId: "", shares: 1 }] });
		setIsDebt(false);
		setIsStatementCharge(false);
		setFees([]);
		setCurrencyCode(null);
		setAmount("");
		setTargetAmount("");
		setCount("1");
		setDate(getLocalDateKey());
		setStatementDate(null);
		setTime(getCurrentLocalTime());
		setTags([]);
		setStoreName("");
		setRecurrenceChange(undefined);
		setCardId(initialCardId ?? "");
	};
	useDialogCloseReset(open, reset);
	const handleOpenChange = (nextOpen: boolean) => {
		onOpenChange(nextOpen);
	};

	// "Descrever com IA" only pre-fills the form; the purchase is saved by the normal submit.
	const applyAiEntry = (values: AiEntryValues) => {
		if (values.description) setDescription(values.description);
		if (values.currency) setCurrencyCode(values.currency);
		if (values.amount) setAmount(values.amount);
		if (values.date) setDate(values.date);
		if (values.installments) setCount(String(Math.min(values.installments, 48)));
		if (values.tags.length > 0) setTags(values.tags);
		if (values.creditCardId && writableCards.some(card => card.id === values.creditCardId))
			setCardId(values.creditCardId);
		if (values.debtSplit) {
			setIsDebt(true);
			setIsStatementCharge(false);
			setDebtSplit(values.debtSplit);
		}
	};
	const pickAiCandidate = (slot: AiEntrySlot, candidate: AiEntryCandidate) => {
		const personIndex = debtPersonIndex(slot);
		if (personIndex !== null) {
			setDebtSplit(current => setDebtParticipant(current, personIndex, candidate.id));
			return;
		}
		const card = writableCards.find(item => item.financialAccountId === candidate.id);
		if (card) setCardId(card.id);
	};

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (
			!Number.isInteger(installmentCount) ||
			installmentCount < 1 ||
			installmentCount > 48 ||
			targetAmountInvalid
		)
			return;
		const operation = onSubmit(cardId, {
			currency: currencyCode,
			debtSplit: isDebt && !isStatementCharge ? { ...debtSplit, currency: debtCurrency } : undefined,
			description: description.trim(),
			fees,
			installments: isStatementCharge ? 1 : installmentCount,
			isStatementCharge,
			purchaseDate: date,
			...(recurrenceChange && {
				recurrenceId: recurrenceChange.recurrenceId,
				recurrenceOccurrenceDate: recurrenceChange.date,
			}),
			statementDate:
				purchaseCard && !isStatementCharge
					? resolvePurchaseStatement(statementOptions, statementDate)
					: null,
			storeName: storeName.trim() || undefined,
			tags,
			targetAmount: isForeignCurrency && hasValidTargetAmount ? parsedTargetAmount : undefined,
			time: time || null,
			totalAmount: total,
		});
		runDialogSave(operation, () => handleOpenChange(false), "Salvando compra…");
	};

	return (
		<Dialog onOpenChange={handleOpenChange} open={open}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Nova compra</DialogTitle>
					<DialogDescription>A previsão da fatura é atualizada na hora.</DialogDescription>
				</DialogHeader>
				<form className="flex min-h-0 min-w-0 flex-1 flex-col gap-5" onSubmit={submit}>
					<DialogBody>
						<div className="mb-4 px-1">
							<AiEntryField
								accepts={["CARD_PURCHASE", "EXPENSE"]}
								onApply={applyAiEntry}
								onPick={pickAiCandidate}
							/>
						</div>
						<PurchaseFormLayout
							amount={
								<MoneyField
									currencyCode={currencyCode}
									id="purchase-amount"
									label="Valor total"
									onValueChange={value => {
										setAmount(value);
										if (value && selectedCurrency === null) setCurrencyCode(currencyCode);
									}}
									required
									value={amount}
								/>
							}
							card={
								<CustomSelect
									disabled={cardsLoading || cardsError || writableCards.length === 0}
									label="Cartão"
									onValueChange={setCardId}
									options={writableCards.map(card => ({
										label: cardLabel(card),
										value: card.id,
									}))}
									placeholder={
										cardsLoading ? "Carregando cartões..." : "Selecione o cartão"
									}
									required
									searchable
									value={cardId}
								/>
							}
							charge={
								<CheckboxField
									checkboxProps={{
										checked: isStatementCharge,
										id: "purchase-is-charge",
										onCheckedChange: checked => {
											setIsStatementCharge(checked === true);
											if (checked) setIsDebt(false);
										},
									}}
								>
									<span>Encargos da fatura (juros, multa ou IOF)</span>
								</CheckboxField>
							}
							currency={
								<CurrencySelect
									onValueChange={nextCurrency => {
										setCurrencyCode(nextCurrency);
										if (nextCurrency === cardCurrency) setTargetAmount("");
									}}
									value={currencyCode}
								/>
							}
							date={
								<DateField
									autoComplete="off"
									id="purchase-date"
									label="Data da compra"
									name="purchase-date"
									onValueChange={setDate}
									required
									value={date}
								/>
							}
							debt={
								<div className="grid gap-3 rounded-2xl border p-3">
									<CheckboxField
										checkboxProps={{
											checked: isDebt,
											disabled: isStatementCharge,
											id: "purchase-is-debt",
											onCheckedChange: checked => {
												setIsDebt(checked === true);
											},
										}}
									>
										<span>Esta compra é de uma dívida</span>
									</CheckboxField>
									{isDebt ? (
										<DebtSplitEditor
											amount={debtAmount}
											currencyCode={debtCurrency}
											onChange={value =>
												setDebtSplit({ ...value, currency: debtCurrency })
											}
											ownerId={ownerKey(purchaseCard) || undefined}
											value={debtSplit}
										/>
									) : null}
								</div>
							}
							description={
								<FormField
									autoComplete="off"
									id="purchase-description"
									label="Descrição"
									name="purchase-description"
									onChange={event => setDescription(event.currentTarget.value)}
									placeholder="Ex: Supermercado do mês"
									type="text"
									value={description}
								/>
							}
							fees={
								<FinancialFeeFields
									baseAmount={
										isForeignCurrency
											? hasValidTargetAmount
												? parsedTargetAmount
												: 0
											: Number(amount) || 0
									}
									currencyCode={cardCurrency}
									fees={fees}
									onChange={setFees}
								/>
							}
							installments={
								<FormField
									autoComplete="off"
									description="Informe 1 para compra à vista."
									disabled={isStatementCharge}
									id="purchase-installments"
									inputMode="numeric"
									label="Total de parcelas"
									name="purchase-installments"
									onChange={event =>
										setCount(event.currentTarget.value.replace(/\D/g, "").slice(0, 2))
									}
									placeholder="12"
									required
									type="text"
									value={isStatementCharge ? "1" : count}
								/>
							}
							notices={
								cardsError ? (
									<div className="text-muted-foreground flex items-center justify-between gap-3 text-sm">
										<span>Não foi possível carregar cartões.</span>
										{onRetryCards ? (
											<Button onClick={onRetryCards} type="button" variant="outline">
												Tentar novamente
											</Button>
										) : null}
									</div>
								) : !cardsLoading && cards.length === 0 ? (
									<p className="text-muted-foreground text-sm">Nenhum cartão cadastrado.</p>
								) : null
							}
							statement={
								purchaseCard && !isStatementCharge ? (
									<PurchaseStatementField
										onValueChange={setStatementDate}
										options={statementOptions}
										value={statementDate}
									/>
								) : null
							}
							store={<StorePicker onValueChange={setStoreName} value={storeName} />}
							summary={
								total > 0 && (installmentCount > 1 || isForeignCurrency || feesTotal > 0) ? (
									<div className="border-primary/15 bg-primary/5 rounded-xl border p-3 text-sm">
										<strong>Valor original: {currency.format(total)}</strong>
										{bookedTotal !== null && (isForeignCurrency || feesTotal > 0) ? (
											<p className="text-muted-foreground mt-1">
												Valor na fatura: {cardFormatter.format(bookedTotal)}
											</p>
										) : isForeignCurrency && feesTotal > 0 ? (
											<p className="text-muted-foreground mt-1">
												Taxas: {cardFormatter.format(feesTotal)}
											</p>
										) : null}
										{installmentCount > 1 && bookedTotal !== null ? (
											<p className="text-muted-foreground mt-1">
												{count}x de {cardFormatter.format(installmentValue)}. Cada
												parcela entra na fatura correspondente.
											</p>
										) : null}
									</div>
								) : null
							}
							tags={
								<TagPicker
									aiContext={{ currency: currencyCode, description, merchant: storeName }}
									onValueChange={setTags}
									value={tags}
								/>
							}
							targetAmount={
								<PurchaseTargetAmountField
									date={date}
									id="purchase-target-amount"
									onValueChange={setTargetAmount}
									sourceAmount={amount}
									sourceCurrency={currencyCode}
									targetCurrency={cardCurrency}
									value={targetAmount}
								/>
							}
							time={
								<TimeField
									id="purchase-time"
									label="Horário"
									name="purchase-time"
									onValueChange={setTime}
									placeholder="14:30"
									value={time}
								/>
							}
						/>
						{!isStatementCharge && (
							<RecurrenceLinkField
								date={date}
								disabled={pending}
								onChange={setRecurrenceChange}
								target={{ ...(purchaseCard ?? {}), id: "", kind: "PURCHASE" }}
								value={recurrenceChange}
							/>
						)}
					</DialogBody>
					<DialogFooter>
						<Button onClick={() => handleOpenChange(false)} type="button" variant="outline">
							Descartar
						</Button>
						<Button
							disabled={
								pending ||
								!cardId ||
								(isDebt && !calculateDebtSplit(debtAmount, debtSplit, debtCurrency)) ||
								total <= 0 ||
								targetAmountInvalid ||
								!Number.isInteger(installmentCount) ||
								installmentCount < 1 ||
								installmentCount > 48
							}
							type="submit"
						>
							{pending ? "Salvando…" : "Salvar compra"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
