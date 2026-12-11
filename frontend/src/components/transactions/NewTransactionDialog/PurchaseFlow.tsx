import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { roundMoney } from "@zaimu/finance/money";
import { useEffect, useRef, useState } from "react";
import { LuCoins, LuHandCoins, LuReceipt } from "react-icons/lu";
import { AiEntryField } from "@/components/ai/AiEntryField";
import { PurchaseStatementField, PurchaseTargetAmountField } from "@/components/credit-card-purchases";
import { FinancialFeeFields } from "@/components/currency";
import { DebtSplitEditor } from "@/components/debts";
import { RecurrenceLinkField } from "@/components/recurrences";
import { ownerKey, useOwnerLabel } from "@/components/sharing";
import { StorePicker } from "@/components/stores";
import { TagPicker } from "@/components/tags";
import { FormField } from "@/components/ui/FormField";
import { TimeField } from "@/components/ui/TimeField";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { usePurchaseStatementChoices } from "@/hooks/use-purchase-statement-choices";
import {
	type AiEntryCandidate,
	type AiEntrySlot,
	type AiEntryValues,
	debtPersonIndex,
	setDebtParticipant,
} from "@/lib/ai-entry";
import type { DebtSplitInput, FinancialFee } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { dataService } from "@/lib/dataService";
import { getCurrentLocalTime, getLocalDateKey } from "@/lib/date";
import { calculateDebtSplit } from "@/lib/debt-split";
import { resolvePurchaseStatement } from "@/lib/purchase-statement-choices";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import type { RecurrenceLinkChange } from "@/lib/recurrence-link";
import { toast } from "@/lib/toast";
import { useCurrencyStore } from "@/stores/currency";
import { formatAmount } from "./amount-format";
import { AmountBox } from "./AmountBox";
import { CardCarousel } from "./CardCarousel";
import { CurrencyMenu } from "./CurrencyMenu";
import { DateTile } from "./DateTile";
import { flowHint, FlowLayout, useFlowSteps } from "./FlowLayout";
import { FlowSummary } from "./FlowSummary";
import { InstallmentStepper, MAX_INSTALLMENTS } from "./InstallmentStepper";
import { ToggleTile } from "./ToggleTile";

type AddPurchaseInput = Parameters<typeof dataService.creditCards.addPurchase>[1];

/** Steps, validation and saving of a credit card purchase. */
export function PurchaseFlow({
	initialCardId,
	lockCard = false,
	onDiscard,
	onSaved,
}: {
	/** Card selected when the flow opens; it wins over the default card. */
	initialCardId?: string;
	/** Offers only the initial card, for flows opened from that card's own screens. */
	lockCard?: boolean;
	onDiscard: () => void;
	onSaved: (title: string, summary: string) => void;
}) {
	const identity = useCacheIdentity();
	const navigate = useNavigate();
	const flow = useFlowSteps();
	const ownerLabel = useOwnerLabel();
	const effectiveCurrency = useCurrencyStore(state => state.currency);
	const cardsQuery = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.creditCards.getAll(),
		queryKey: queryKeys.creditCards.list(identity!),
	});
	const accountsQuery = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const [cardId, setCardId] = useState(initialCardId ?? "");
	const [amount, setAmount] = useState("");
	const [selectedCurrency, setSelectedCurrency] = useState<string | null>(null);
	const [targetAmount, setTargetAmount] = useState("");
	const [installments, setInstallments] = useState(1);
	const [date, setDate] = useState(getLocalDateKey);
	const [statementDate, setStatementDate] = useState<string | null>(null);
	const [time, setTime] = useState(getCurrentLocalTime);
	const [description, setDescription] = useDebouncedInput("", () => undefined);
	const [storeName, setStoreName] = useState("");
	const [tags, setTags] = useState<string[]>([]);
	const [isStatementCharge, setIsStatementCharge] = useState(false);
	const [feesOn, setFeesOn] = useState(false);
	const [fees, setFees] = useState<FinancialFee[]>([]);
	const [isDebt, setIsDebt] = useState(false);
	const [debtSplit, setDebtSplit] = useState<DebtSplitInput>({
		mode: "SHARES",
		ownerShares: null,
		participants: [{ debtPersonId: "", shares: 1 }],
	});
	const [recurrenceChange, setRecurrenceChange] = useState<RecurrenceLinkChange>(undefined);
	const [tried, setTried] = useState(false);

	const cards = cardsQuery.data ?? [];
	const writableCards = cards.filter(
		card => card.access !== "VIEW" && (!lockCard || card.id === initialCardId),
	);
	const defaultCardApplied = useRef(false);
	useEffect(() => {
		if (defaultCardApplied.current || !accountsQuery.data || !cardsQuery.data) return;
		defaultCardApplied.current = true;
		// The default card is the actor's own preference; shared owners' defaults never apply here.
		const defaultAccountId = accountsQuery.data.find(
			candidate => candidate.isDefaultCard && candidate.type === "CREDIT_CARD" && !candidate.isHidden,
		)?.id;
		const defaultCard =
			writableCards.find(card => card.financialAccountId === defaultAccountId) ??
			(writableCards.length === 1 ? writableCards[0] : undefined);
		if (defaultCard) setCardId(current => current || defaultCard.id);
	}, [accountsQuery.data, cardsQuery.data]);

	const card = cards.find(item => item.id === cardId);
	const statementOptions = usePurchaseStatementChoices(card, date);
	const cardCurrency = card?.currency ?? effectiveCurrency;
	const currencyCode = selectedCurrency ?? cardCurrency;
	const isForeignCurrency = currencyCode !== cardCurrency;
	const total = Number(amount || 0);
	const feeList = feesOn ? fees : [];
	const feesTotal = roundMoney(
		feeList.reduce((sum, fee) => sum + (Number(fee.amount) || 0), 0),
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
	const installmentCount = isStatementCharge ? 1 : installments;
	const debtOn = isDebt && !isStatementCharge;
	const cardLabel = card ? ownerLabel(getCreditCardDisplayName(card), card) : "";

	const requirements: [string, boolean][] = [
		["cartão", Boolean(card)],
		["valor", total > 0],
		...(targetAmountInvalid ? ([["valor na fatura", false]] as [string, boolean][]) : []),
		...(feeList.length
			? ([["taxas", feeList.every(fee => fee.name.trim() && Number(fee.amount) > 0)]] as [
					string,
					boolean,
				][])
			: []),
		...(debtOn
			? ([["rateio", Boolean(calculateDebtSplit(debtAmount, debtSplit, debtCurrency))]] as [
					string,
					boolean,
				][])
			: []),
	];
	const missing = requirements.filter(([, ok]) => !ok).map(([name]) => name);
	const canSave = missing.length === 0;
	const baseReady = Boolean(card) && total > 0;
	const summary = baseReady
		? `${cardLabel} · ${formatAmount(amount, currencyCode)} ${installmentCount === 1 ? "à vista" : `em ${installmentCount}x`}`
		: "Obrigatórios ainda não preenchidos";
	const steps = [
		{ done: baseReady && !targetAmountInvalid, label: "Compra", required: true },
		{ done: Boolean(description.trim() || storeName || tags.length), label: "Detalhes", required: false },
		{ done: Boolean(isStatementCharge || feeList.length || debtOn), label: "Extras", required: false },
	];

	const purchase = useMutation({
		meta: { cacheOperations: ["statement", "recurring"] },
		mutationFn: ({ cardId, data }: { cardId: string; data: AddPurchaseInput }) =>
			dataService.creditCards.addPurchase(cardId, data),
		onError: (error, variables) => {
			toast.error(error.message || "Não foi possível salvar a compra.", {
				action: { label: "Tentar novamente", onClick: () => purchase.mutate(variables) },
			});
		},
		onSuccess: () => onSaved("Compra salva", summary),
	});

	const submit = () => {
		if (purchase.isPending) return;
		if (!canSave || !card) {
			setTried(true);
			if (!baseReady || targetAmountInvalid) flow.go(1);
			return;
		}
		purchase.mutate({
			cardId: card.id,
			data: {
				currency: currencyCode,
				debtSplit: debtOn ? { ...debtSplit, currency: debtCurrency } : undefined,
				description: description.trim(),
				fees: feeList,
				installments: installmentCount,
				isStatementCharge,
				purchaseDate: date,
				...(recurrenceChange && {
					recurrenceId: recurrenceChange.recurrenceId,
					recurrenceOccurrenceDate: recurrenceChange.date,
				}),
				statementDate: isStatementCharge
					? null
					: resolvePurchaseStatement(statementOptions, statementDate),
				storeName: storeName.trim() || undefined,
				tags,
				targetAmount: isForeignCurrency && hasValidTargetAmount ? parsedTargetAmount : undefined,
				time: time || null,
				totalAmount: total,
			},
		});
	};
	// "Descrever com IA" only pre-fills the flow; the purchase is saved by the normal submit.
	const applyAiEntry = (values: AiEntryValues) => {
		if (values.description) setDescription(values.description);
		if (values.currency) setSelectedCurrency(values.currency);
		if (values.amount) setAmount(values.amount);
		if (values.date) setDate(values.date);
		if (values.installments) setInstallments(Math.min(values.installments, MAX_INSTALLMENTS));
		if (values.tags.length > 0) setTags(values.tags);
		if (values.creditCardId && writableCards.some(item => item.id === values.creditCardId)) {
			setCardId(values.creditCardId);
			setStatementDate(null);
		}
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
		const picked = writableCards.find(item => item.financialAccountId === candidate.id);
		if (picked) {
			setCardId(picked.id);
			setStatementDate(null);
		}
	};
	const required = (ok: boolean, message = "Obrigatório") => (tried && !ok ? message : null);
	const installmentNote = isStatementCharge
		? "Encargos não parcelam"
		: installmentCount === 1
			? "Sem parcelamento"
			: total > 0
				? `${installmentCount}x de ${formatAmount(
						String(
							roundMoney(
								(bookedTotal ?? total) / installmentCount,
								bookedTotal !== null ? cardCurrency : currencyCode,
							),
						),
						bookedTotal !== null ? cardCurrency : currencyCode,
					)}`
				: `${installmentCount} parcelas`;

	const stepOne = (
		<>
			<AiEntryField
				accepts={["CARD_PURCHASE", "EXPENSE"]}
				appearance="flow"
				onApply={applyAiEntry}
				onPick={pickAiCandidate}
			/>
			<CardCarousel
				accounts={accountsQuery.data ?? []}
				cards={writableCards}
				error={required(Boolean(card), "Escolha um cartão")}
				loadError={cardsQuery.isError}
				loading={cardsQuery.isPending || accountsQuery.isPending}
				onAddCard={() => void navigate({ to: "/credit-cards" })}
				onRetry={() => void cardsQuery.refetch()}
				onValueChange={id => {
					setCardId(id);
					setStatementDate(null);
				}}
				value={cardId}
			/>
			<AmountBox
				assetCode={currencyCode}
				currency={
					<CurrencyMenu
						allowCrypto={false}
						label="Moeda da compra"
						onValueChange={next => {
							setSelectedCurrency(next);
							if (next === cardCurrency) setTargetAmount("");
						}}
						value={currencyCode}
					/>
				}
				error={required(total > 0, "Informe o valor da compra")}
				id="purchase-amount"
				label="Valor total"
				onValueChange={value => {
					setAmount(value);
					if (value && selectedCurrency === null) setSelectedCurrency(currencyCode);
				}}
				value={amount}
			/>
			<div className="grid min-w-0 grid-cols-2 gap-2.5">
				<InstallmentStepper
					disabled={isStatementCharge}
					note={installmentNote}
					onValueChange={setInstallments}
					value={installmentCount}
				/>
				<DateTile id="purchase-date" label="Data da compra" onValueChange={setDate} value={date} />
			</div>
			{card && !isStatementCharge ? (
				<PurchaseStatementField
					appearance="flow"
					onValueChange={setStatementDate}
					options={statementOptions}
					value={statementDate}
				/>
			) : null}
			{isForeignCurrency && total > 0 ? (
				<div
					className="rounded-[18px] border border-white/8 bg-white/3 px-4 py-3.5"
					style={{ animation: "zcFade .3s ease" }}
				>
					<PurchaseTargetAmountField
						date={date}
						id="purchase-target-amount"
						onValueChange={setTargetAmount}
						sourceAmount={amount}
						sourceCurrency={currencyCode}
						targetCurrency={cardCurrency}
						value={targetAmount}
					/>
				</div>
			) : null}
			{total > 0 && card ? (
				<div
					className="flex flex-col gap-1 rounded-[14px] border border-[oklch(0.7_0.18_285/.22)] bg-[oklch(0.55_0.21_285/.08)] px-3.5 py-3"
					style={{ animation: "zcFade .3s ease" }}
				>
					<span className="text-[13px] font-bold text-[#f4f4f8]">
						Valor original: {formatAmount(amount, currencyCode)}
					</span>
					{bookedTotal !== null && (isForeignCurrency || feesTotal > 0) ? (
						<span className="text-xs text-[#a3a3b4]">
							Valor na fatura: {formatAmount(String(bookedTotal), cardCurrency)}
						</span>
					) : null}
					{installmentCount > 1 && bookedTotal !== null ? (
						<span className="text-xs text-[#a3a3b4]">
							{installmentCount}x de{" "}
							{formatAmount(
								String(roundMoney(bookedTotal / installmentCount, cardCurrency)),
								cardCurrency,
							)}
							. Cada parcela entra na fatura correspondente.
						</span>
					) : null}
				</div>
			) : null}
			{!isStatementCharge ? (
				<RecurrenceLinkField
					appearance="flow"
					date={date}
					disabled={purchase.isPending}
					onChange={setRecurrenceChange}
					target={{ ...(card ?? {}), id: "", kind: "PURCHASE" }}
					value={recurrenceChange}
				/>
			) : null}
		</>
	);

	const stepTwo = (
		<>
			<FlowSummary ready={baseReady} text={summary} />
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
			<div className="grid min-w-0 gap-2.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
				<StorePicker appearance="flow" onValueChange={setStoreName} value={storeName} />
				<TimeField
					id="purchase-time"
					label="Horário"
					name="purchase-time"
					onValueChange={setTime}
					placeholder="14:30"
					value={time}
				/>
			</div>
			<TagPicker
				aiContext={{ currency: currencyCode, description, merchant: storeName }}
				appearance="flow"
				onValueChange={setTags}
				value={tags}
			/>
		</>
	);

	const stepThree = (
		<>
			<FlowSummary ready={baseReady} text={summary} />
			<div className="flex flex-col gap-2">
				<ToggleTile
					checked={isStatementCharge}
					color="#fbbf24"
					description="Juros, multa ou IOF"
					icon={LuReceipt}
					label="Encargos da fatura"
					onCheckedChange={checked => {
						setIsStatementCharge(checked);
						if (checked) {
							setIsDebt(false);
							setRecurrenceChange(undefined);
						}
					}}
				/>
				<ToggleTile
					checked={feesOn}
					color="#60a5fa"
					description={
						feeList.length
							? `${feeList.length} ${feeList.length > 1 ? "taxas" : "taxa"}${feesTotal ? ` · ${formatAmount(String(feesTotal), cardCurrency)}` : ""}`
							: "Anuidade, saque, IOF ou outras"
					}
					icon={LuCoins}
					label="Taxas"
					onCheckedChange={checked => {
						setFeesOn(checked);
						if (checked && !fees.length) setFees([{ amount: 0, name: "IOF", type: "FIXED" }]);
					}}
				/>
				{feesOn ? (
					<div
						className="rounded-2xl border border-white/7 bg-white/2 p-3"
						style={{ animation: "zcFade .3s ease" }}
					>
						<FinancialFeeFields
							baseAmount={
								isForeignCurrency ? (hasValidTargetAmount ? parsedTargetAmount : 0) : total
							}
							currencyCode={cardCurrency}
							fees={fees}
							onChange={setFees}
						/>
					</div>
				) : null}
				<ToggleTile
					checked={debtOn}
					color="#ff6b81"
					description={
						isStatementCharge ? "Indisponível para encargos" : "Dividida ou paga por outra pessoa"
					}
					disabled={isStatementCharge}
					icon={LuHandCoins}
					label="É de uma dívida"
					onCheckedChange={setIsDebt}
				/>
				{debtOn ? (
					<div
						className="rounded-2xl border border-white/7 bg-white/2 p-3"
						style={{ animation: "zcFade .3s ease" }}
					>
						<DebtSplitEditor
							amount={debtAmount}
							currencyCode={debtCurrency}
							onChange={value => setDebtSplit({ ...value, currency: debtCurrency })}
							ownerId={ownerKey(card) || undefined}
							value={debtSplit}
						/>
					</div>
				) : null}
			</div>
		</>
	);

	return (
		<FlowLayout
			canSave={canSave}
			flow={flow}
			hint={
				!cardsQuery.isPending && !cardsQuery.isError && writableCards.length === 0
					? "Cadastre um cartão para registrar compras"
					: flowHint(missing, flow.step, steps.length)
			}
			onDiscard={onDiscard}
			onSubmit={submit}
			pending={purchase.isPending}
			saveLabel="Salvar compra"
			steps={steps}
		>
			{flow.step === 1 ? stepOne : flow.step === 2 ? stepTwo : stepThree}
		</FlowLayout>
	);
}
