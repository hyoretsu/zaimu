import { useMutation, useQuery } from "@tanstack/react-query";
import { currencyScale, roundMoney } from "@zaimu/finance/money";
import { purchaseFeeTotal } from "@zaimu/finance/purchase-fees";
import { type SyntheticEvent, useEffect, useId, useRef, useState } from "react";
import { LuCheck, LuPencil, LuUndo2 } from "react-icons/lu";
import {
	PurchaseFormLayout,
	PurchaseStatementField,
	PurchaseTargetAmountField,
} from "@/components/credit-card-purchases";
import { CurrencySelect, FinancialFeeFields } from "@/components/currency";
import { DebtSplitEditor } from "@/components/debts";
import { RecurrenceLinkField } from "@/components/recurrences";
import { ownerKey } from "@/components/sharing";
import { StorePicker } from "@/components/stores";
import { TagPicker } from "@/components/tags";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateField } from "@/components/ui/DateField";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import {
	glassDialogBody,
	GlassDialogContent,
	GlassDialogFooter,
	GlassDialogHeader,
} from "@/components/ui/GlassDialog";
import { MoneyField } from "@/components/ui/MoneyField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TimeField } from "@/components/ui/TimeField";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { usePurchaseStatementChoices } from "@/hooks/use-purchase-statement-choices";
import type { CreditCard, CreditPurchase, DebtSplitInput, FinancialFee } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { dataService } from "@/lib/dataService";
import { calculateDebtSplit, debtSplitToInput } from "@/lib/debt-split";
import { runDialogSave } from "@/lib/dialog-save";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { resolvePurchaseStatement } from "@/lib/purchase-statement-choices";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { applyRecurrenceLink, type RecurrenceLinkChange } from "@/lib/recurrence-link";
import { getUpdatedStoreName } from "@/lib/store-name";

/** Fees in the card's currency, derived from the purchase's own fees and rate. */
const bookedFees = (
	source: {
		currency?: string | null;
		exchangeRate?: number | null;
		fees?: FinancialFee[];
		originalAmount?: number | null;
	},
	bookingCurrency: string,
) => purchaseFeeTotal({ ...source, bookingCurrency });

interface CreditPurchaseDetailsUpdate {
	creditCardId?: string;
	description: string;
	debtSplit?: DebtSplitInput | null;
	currency?: string;
	fees?: FinancialFee[];
	installments: number;
	storeName?: string | null;
	purchaseDate: string;
	statementDate?: string | null;
	targetAmount?: number | null;
	time?: string | null;
	tags: string[];
	totalAmount: number;
}
type CreditPurchaseUpdate = CreditPurchaseDetailsUpdate | { installmentAmount: number };

export function EditCreditPurchaseDialog({
	cards,
	currentCard,
	onOpenChange,
	onRefund,
	onSubmit,
	open,
	pending,
	purchase,
	creditCardId,
}: {
	cards?: CreditCard[];
	currentCard?: CreditCard;
	creditCardId?: string;
	onOpenChange: (open: boolean) => void;
	onRefund?: () => void;
	onSubmit: (data: CreditPurchaseUpdate) => Promise<unknown>;
	open: boolean;
	pending: boolean;
	purchase: CreditPurchase;
}) {
	const identity = useCacheIdentity();
	const sourceCardId = creditCardId ?? purchase.creditCardId;
	const cardsQuery = useQuery({
		enabled: open && Boolean(identity) && !cards && !purchase.parentId && !purchase.isStatementCharge,
		queryFn: () => dataService.creditCards.getAll(),
		queryKey: queryKeys.creditCards.list(identity!),
	});
	const availableCards = cards ?? cardsQuery.data ?? [];
	const cardOptions = availableCards.map(card => ({
		label: getCreditCardDisplayName(card),
		value: card.id,
	}));
	if (sourceCardId && !cardOptions.some(option => option.value === sourceCardId)) {
		cardOptions.unshift({
			label: currentCard ? getCreditCardDisplayName(currentCard) : "Cartão atual",
			value: sourceCardId,
		});
	}
	const canonical = useQuery({
		enabled: open && Boolean(identity) && Boolean(sourceCardId) && !purchase.isStatementCharge,
		queryFn: () =>
			dataService.creditCards.getPurchaseEditDetails(
				sourceCardId!,
				purchase.purchaseId ?? purchase.parentId ?? purchase.id,
			),
		queryKey: [
			...queryKeys.creditCards.all(identity!),
			"purchase-edit",
			sourceCardId,
			purchase.purchaseId ?? purchase.parentId ?? purchase.id,
		],
	});
	const original = canonical.data;
	const cardOptionsUnavailable = Boolean(
		sourceCardId && !purchase.isStatementCharge && (canonical.isPending || canonical.isError),
	);
	const isSynced = purchase.isSynced === true;
	const installmentsLocked = isSynced || Boolean(original?.installmentImportedNumbers.length);
	const isFullySynced = original
		? new Set(original.installmentImportedNumbers).size === purchase.installments
		: purchase.isFullySynced === true;
	const originalAmount =
		original?.originalAmount ??
		purchase.originalAmount ??
		(original
			? original.totalAmountCents / currencyScale(purchase.bookingCurrency ?? "BRL") -
				bookedFees({ ...original, originalAmount: null }, purchase.bookingCurrency ?? "BRL")
			: purchase.totalAmount -
				bookedFees({ ...purchase, originalAmount: null }, purchase.bookingCurrency ?? "BRL"));
	const isRefinancing = Boolean(original?.refinancedFromPurchaseId ?? purchase.refinancedFromPurchaseId);
	const hasRefinancing =
		isRefinancing ||
		Boolean((original?.refinancingPurchaseIds ?? purchase.refinancingPurchaseIds)?.length);
	const cardLocked =
		hasRefinancing ||
		isSynced ||
		Boolean(original?.externalId || original?.installmentImportedNumbers?.length);
	const [selectedCardId, setSelectedCardId] = useState(sourceCardId ?? "");
	const selectedCard =
		availableCards.find(card => card.id === selectedCardId) ??
		(selectedCardId === currentCard?.id ? currentCard : undefined);
	const cardCurrency = selectedCard?.currency ?? purchase.bookingCurrency ?? "BRL";
	const [description, setDescription] = useDebouncedInput(
		isRefinancing ? purchase.description.replace(/^Parcelamento - /u, "") : purchase.description,
		() => undefined,
	);
	const [debtSplit, setDebtSplit] = useState<DebtSplitInput>(() => ({
		...debtSplitToInput(purchase.debtSplit),
		currency: cardCurrency,
	}));
	const [isDebt, setIsDebt] = useState(Boolean(purchase.debtSplit));
	const [amount, setAmount] = useState(
		String(
			purchase.parentId
				? purchase.installmentAmount
				: (purchase.originalAmount ??
						purchase.totalAmount -
							bookedFees(
								{ ...purchase, originalAmount: null },
								purchase.bookingCurrency ?? "BRL",
							)),
		),
	);
	const [currencyCode, setCurrencyCode] = useState(purchase.currency ?? "BRL");
	const isForeignCurrency = currencyCode !== cardCurrency;
	const currency = createCurrencyFormatter(currencyCode);
	const cardFormatter = createCurrencyFormatter(cardCurrency);
	const initialBookedPrincipal = (
		total: number,
		feeTotal: number | null | undefined,
		bookingCurrency: string,
	) => {
		const principal = roundMoney(total - (feeTotal ?? 0), bookingCurrency);
		return principal > 0 ? String(principal) : "";
	};
	const [targetAmount, setTargetAmount] = useState(() =>
		(purchase.currency ?? cardCurrency) !== cardCurrency
			? initialBookedPrincipal(
					purchase.totalAmount,
					bookedFees(purchase, purchase.bookingCurrency ?? cardCurrency),
					purchase.bookingCurrency ?? cardCurrency,
				)
			: "",
	);
	const targetAmountEdited = useRef(false);
	const [fees, setFees] = useState<FinancialFee[]>(purchase.fees ?? []);

	const [count, setCount] = useDebouncedInput(String(purchase.installments), () => undefined);
	const [date, setDate] = useState(purchase.purchaseDate.slice(0, 10));
	const amountEdited = useRef(false);
	const dateEdited = useRef(false);
	const statementOptions = usePurchaseStatementChoices(selectedCard, date);
	const [time, setTime] = useState(purchase.time ?? "");
	const timeEdited = useRef(false);
	const [statementPick, setStatementPick] = useState<string | null | undefined>(undefined);
	const [tags, setTags] = useState(() => purchase.tags ?? []);
	const [storeName, setStoreName] = useState(purchase.storeName ?? "");
	const [validationError, setValidationError] = useState<string | null>(null);
	const [recurrenceChange, setRecurrenceChange] = useState<RecurrenceLinkChange>(undefined);
	const purchaseRecordId = purchase.purchaseId ?? purchase.parentId ?? purchase.id;
	const linkRecurrence = useMutation({
		meta: { cacheOperations: ["recurring", "statement"] },
		mutationFn: (change: RecurrenceLinkChange) =>
			applyRecurrenceLink({
				change,
				current: purchase.recurrenceId
					? { date: purchase.recurrenceOccurrenceDate, recurrenceId: purchase.recurrenceId }
					: null,
				kind: "PURCHASE",
				recordId: purchaseRecordId,
			}),
	});
	const installmentAmountId = useId();

	useEffect(() => {
		if (!open) return;
		setStoreName(purchase.storeName ?? "");
		setDebtSplit({
			...debtSplitToInput(original?.debtSplit ?? purchase.debtSplit),
			currency: cardCurrency,
		});
		setIsDebt(Boolean(original?.debtSplit ?? purchase.debtSplit));
	}, [cardCurrency, open, original?.debtSplit, purchase.debtSplit, purchase.storeName]);

	useEffect(() => {
		if (!open) return;
		timeEdited.current = false;
		setTime(purchase.time ?? "");
	}, [open, purchase.id]);

	useEffect(() => {
		if (open && original && !purchase.parentId && !timeEdited.current) setTime(original.time ?? "");
	}, [open, original, purchase.id, purchase.parentId]);
	useEffect(() => {
		if (open && original && !purchase.parentId) {
			const bookingCurrency = purchase.bookingCurrency ?? cardCurrency;
			if (!amountEdited.current)
				setAmount(
					String(
						original.originalAmount ??
							original.totalAmountCents / currencyScale(bookingCurrency) -
								bookedFees({ ...original, originalAmount: null }, bookingCurrency),
					),
				);
			if (!targetAmountEdited.current) {
				const origCurrency = original.currency ?? purchase.currency ?? cardCurrency;
				setTargetAmount(
					origCurrency !== cardCurrency
						? initialBookedPrincipal(
								original.totalAmountCents / currencyScale(bookingCurrency),
								bookedFees(original, bookingCurrency),
								bookingCurrency,
							)
						: "",
				);
			}
			if (!dateEdited.current) setDate(original.purchaseDate.slice(0, 10));
		}
	}, [open, original?.id, original?.totalAmountCents, original?.purchaseDate]);
	const purchaseAmount = Number(amount);
	const totalAmount = purchaseAmount;
	const feesTotal = roundMoney(
		fees.reduce((sum, fee) => sum + (Number(fee.amount) || 0), 0),
		cardCurrency,
	);
	const parsedTargetAmount = isForeignCurrency && targetAmount.trim() !== "" ? Number(targetAmount) : null;
	const hasValidTargetAmount =
		parsedTargetAmount !== null && Number.isFinite(parsedTargetAmount) && parsedTargetAmount > 0;
	const bookedPrincipal = isForeignCurrency
		? hasValidTargetAmount
			? parsedTargetAmount
			: totalAmount * (purchase.exchangeRate ?? 1)
		: totalAmount;
	const bookedTotal = roundMoney(bookedPrincipal + feesTotal, cardCurrency);
	const installments = Number.parseInt(count, 10);
	if (purchase.parentId)
		return (
			<Dialog onOpenChange={onOpenChange} open={open}>
				<GlassDialogContent>
					<GlassDialogHeader
						description="Altera somente esta parcela. O total da compra será recalculado pela soma das parcelas."
						icon={<LuPencil aria-hidden="true" className="size-[18px]" />}
						title="Editar valor da parcela"
					/>
					<DialogBody className="m-0 min-h-0 flex-1">
						<div className={glassDialogBody}>
							<MoneyField
								disabled={isSynced}
								id={installmentAmountId}
								label={`Valor da parcela ${purchase.currentInstallment}/${purchase.installments}`}
								onValueChange={setAmount}
								required
								value={amount}
							/>
						</div>
					</DialogBody>
					<GlassDialogFooter>
						<Button onClick={() => onOpenChange(false)} size="xl" variant="outline">
							Descartar
						</Button>
						<Button
							disabled={
								pending || isSynced || !Number.isFinite(Number(amount)) || Number(amount) <= 0
							}
							onClick={() =>
								runDialogSave(
									onSubmit({ installmentAmount: Number(amount) }),
									() => onOpenChange(false),
									"Salvando compra…",
								)
							}
							size="xl"
						>
							{pending ? (
								<CatSpinner size={20} />
							) : (
								<LuCheck aria-hidden="true" className="size-4" />
							)}
							{pending ? "Salvando…" : "Salvar"}
						</Button>
					</GlassDialogFooter>
				</GlassDialogContent>
			</Dialog>
		);
	if (sourceCardId && !purchase.isStatementCharge && !canonical.data)
		return (
			<Dialog onOpenChange={onOpenChange} open={open}>
				<GlassDialogContent>
					<GlassDialogHeader
						description="Dados da compra original."
						icon={<LuPencil aria-hidden="true" className="size-[18px]" />}
						title="Editar compra"
					/>
					<DialogBody className="m-0 min-h-0 flex-1">
						<div className={glassDialogBody}>
							{canonical.isPending ? (
								<div className="grid gap-5">
									{[1, 2, 3, 4].map(field => (
										<Skeleton className="h-16" key={field} />
									))}
								</div>
							) : (
								<p className="text-destructive text-sm">
									Não foi possível carregar a compra original.
								</p>
							)}
						</div>
					</DialogBody>
					<GlassDialogFooter>
						<Button onClick={() => onOpenChange(false)} size="xl" variant="outline">
							Descartar
						</Button>
						{canonical.isError && (
							<Button onClick={() => void canonical.refetch()} size="xl" variant="outline">
								Tentar novamente
							</Button>
						)}
					</GlassDialogFooter>
				</GlassDialogContent>
			</Dialog>
		);
	const installmentAmount = bookedTotal / (installments || 1);

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		const submitted = new FormData(event.currentTarget);
		const submittedAmount = isFullySynced ? originalAmount : Number(submitted.get("purchaseAmount"));
		const submittedInstallments =
			installmentsLocked || purchase.isStatementCharge
				? purchase.installments
				: Number(submitted.get("credit-purchase-installments"));
		const rawTargetAmount = isForeignCurrency
			? String(submitted.get("purchaseTargetAmount") ?? "").trim()
			: "";
		const submittedTargetAmount =
			isForeignCurrency && !isFullySynced && rawTargetAmount !== "" ? Number(rawTargetAmount) : null;
		if (
			!Number.isFinite(submittedAmount) ||
			submittedAmount <= 0 ||
			!Number.isInteger(submittedInstallments) ||
			submittedInstallments < 1 ||
			submittedInstallments > 48
		) {
			setValidationError("Informe um valor positivo e uma quantidade de parcelas entre 1 e 48.");
			return;
		}
		if (
			submittedTargetAmount !== null &&
			(!Number.isFinite(submittedTargetAmount) || submittedTargetAmount <= 0)
		) {
			setValidationError(`Informe um valor em ${cardCurrency} maior que zero ou deixe vazio.`);
			return;
		}
		setValidationError(null);
		const updatedStoreName = getUpdatedStoreName(purchase.storeName, storeName);
		const operation = onSubmit({
			creditCardId: selectedCardId,
			currency: currencyCode,
			debtSplit: isDebt && !purchase.isStatementCharge ? debtSplit : null,
			description: `${isRefinancing ? "Parcelamento - " : ""}${description.trim()}`,
			fees,
			installments: submittedInstallments,
			purchaseDate: isSynced ? purchase.purchaseDate.slice(0, 10) : date,
			...(statementPick !== undefined &&
				selectedCard &&
				!installmentsLocked && {
					statementDate: resolvePurchaseStatement(statementOptions, statementPick),
				}),
			...(updatedStoreName !== undefined && { storeName: updatedStoreName }),
			tags,
			targetAmount: isForeignCurrency && !isFullySynced ? submittedTargetAmount : null,
			time: time || null,
			totalAmount: submittedAmount,
		});
		runDialogSave(
			recurrenceChange === undefined
				? operation
				: operation.then(() => linkRecurrence.mutateAsync(recurrenceChange)),
			() => onOpenChange(false),
			"Salvando compra…",
		);
	};

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<GlassDialogContent>
				<GlassDialogHeader
					description={
						!isRefinancing
							? "As alterações afetam a compra inteira e suas próximas parcelas."
							: undefined
					}
					icon={<LuPencil aria-hidden="true" className="size-[18px]" />}
					title={isRefinancing ? "Editar reparcelamento" : "Editar compra"}
				/>
				<form className="flex min-h-0 min-w-0 flex-1 flex-col" onSubmit={submit}>
					<DialogBody className="m-0 min-h-0 flex-1">
						<div className={glassDialogBody}>
							{onRefund ? (
								<Button onClick={onRefund} size="xl" type="button" variant="outline">
									<LuUndo2 aria-hidden="true" className="size-4" />
									Registrar reembolso
								</Button>
							) : null}
							{validationError ? (
								<p className="text-destructive text-sm" role="alert">
									{validationError}
								</p>
							) : null}
							{canonical.isError ? (
								<p className="text-destructive text-sm">
									Não foi possível verificar a troca de cartão.
								</p>
							) : null}
							<PurchaseFormLayout
								amount={
									<MoneyField
										aria-describedby={
											isFullySynced ? "purchase-amount-confirmed" : undefined
										}
										currencyCode={currencyCode}
										disabled={isFullySynced}
										id="credit-purchase-amount"
										label="Valor total"
										onValueChange={value => {
											amountEdited.current = true;
											setAmount(value);
										}}
										rawValueName="purchaseAmount"
										required
										value={amount}
									/>
								}
								card={
									!purchase.isStatementCharge && sourceCardId ? (
										<CustomSelect
											disabled={
												cardLocked ||
												(!cards && (cardsQuery.isPending || cardsQuery.isError)) ||
												cardOptionsUnavailable
											}
											label="Cartão"
											onValueChange={setSelectedCardId}
											options={cardOptions}
											placeholder="Selecione o cartão"
											required
											searchable
											value={selectedCardId}
											variant="glass"
										/>
									) : null
								}
								currency={
									<CurrencySelect
										disabled={isSynced}
										onValueChange={nextCurrency => {
											setCurrencyCode(nextCurrency);
											if (nextCurrency === cardCurrency) {
												targetAmountEdited.current = true;
												setTargetAmount("");
											}
										}}
										value={currencyCode}
									/>
								}
								date={
									<DateField
										autoComplete="off"
										description={
											isSynced
												? "Compras sincronizadas não permitem alterar a data."
												: undefined
										}
										disabled={isSynced}
										id="credit-purchase-date"
										label="Data da compra"
										name="credit-purchase-date"
										onValueChange={value => {
											dateEdited.current = true;
											setDate(value);
										}}
										required
										value={date}
									/>
								}
								debt={
									<div className="grid gap-3 rounded-2xl border p-3">
										<CheckboxField
											checkboxProps={{
												checked: isDebt,
												disabled: purchase.isStatementCharge,
												id: "edit-purchase-is-debt",
												onCheckedChange: checked => {
													setIsDebt(checked === true);
												},
											}}
										>
											<span>Esta compra é de uma dívida</span>
										</CheckboxField>
										{isDebt ? (
											<DebtSplitEditor
												amount={bookedTotal}
												currencyCode={cardCurrency}
												onChange={value =>
													setDebtSplit({
														...value,
														currency: cardCurrency,
													})
												}
												ownerId={ownerKey(selectedCard ?? currentCard) || undefined}
												value={debtSplit}
											/>
										) : null}
									</div>
								}
								description={
									<FormField
										autoComplete="off"
										description={
											hasRefinancing && !isRefinancing
												? "Nome e tags são compartilhados com a compra original e seus reparcelamentos. Datas e horários são independentes."
												: undefined
										}
										id="credit-purchase-description"
										label="Descrição"
										name="credit-purchase-description"
										onChange={event => setDescription(event.currentTarget.value)}
										placeholder="Ex: Supermercado do mês"
										type="text"
										value={description}
									/>
								}
								fees={
									<>
										{isFullySynced ? (
											<p
												className="text-muted-foreground text-sm"
												id="purchase-amount-confirmed"
											>
												Todas as parcelas estão sincronizadas. O valor total já está
												confirmado.
											</p>
										) : null}
										<FinancialFeeFields
											baseAmount={
												isForeignCurrency
													? hasValidTargetAmount
														? parsedTargetAmount
														: 0
													: Number(amount) || 0
											}
											currencyCode={cardCurrency}
											disabled={isFullySynced}
											fees={fees}
											onChange={setFees}
										/>
									</>
								}
								installments={
									<FormField
										autoComplete="off"
										description={
											installmentsLocked
												? "Compras sincronizadas não permitem alterar a quantidade de parcelas."
												: undefined
										}
										disabled={installmentsLocked || purchase.isStatementCharge}
										id="credit-purchase-installments"
										inputMode="numeric"
										label="Total de parcelas"
										name="credit-purchase-installments"
										onChange={event =>
											setCount(event.currentTarget.value.replace(/\D/g, "").slice(0, 2))
										}
										placeholder="12"
										required
										type="text"
										value={count}
									/>
								}
								statement={
									selectedCard && !purchase.isStatementCharge ? (
										<PurchaseStatementField
											disabled={installmentsLocked}
											onValueChange={setStatementPick}
											options={statementOptions}
											value={
												statementPick !== undefined
													? statementPick
													: (original?.statementDate ?? null)
											}
										/>
									) : null
								}
								store={<StorePicker onValueChange={setStoreName} value={storeName} />}
								summary={
									totalAmount > 0 ? (
										<div className="border-primary/15 bg-primary/5 rounded-xl border p-3 text-sm">
											<strong>Valor original: {currency.format(totalAmount)}</strong>
											{(!isForeignCurrency && feesTotal > 0) ||
											(isForeignCurrency && hasValidTargetAmount) ? (
												<p className="text-muted-foreground mt-1">
													Valor na fatura: {cardFormatter.format(bookedTotal)}
												</p>
											) : isForeignCurrency && feesTotal > 0 ? (
												<p className="text-muted-foreground mt-1">
													Taxas: {cardFormatter.format(feesTotal)}
												</p>
											) : null}
											{installments > 1 &&
											(!isForeignCurrency || hasValidTargetAmount) ? (
												<p className="text-muted-foreground mt-1">
													{installments}x de{" "}
													{cardFormatter.format(installmentAmount)}.
												</p>
											) : null}
										</div>
									) : null
								}
								tags={
									<TagPicker
										aiContext={{ description, merchant: storeName }}
										appearance="flow"
										disabled={pending}
										onValueChange={setTags}
										value={tags}
									/>
								}
								targetAmount={
									<PurchaseTargetAmountField
										date={date}
										disabled={isFullySynced}
										id="credit-purchase-target-amount"
										onValueChange={value => {
											targetAmountEdited.current = true;
											setTargetAmount(value);
										}}
										rawValueName="purchaseTargetAmount"
										sourceAmount={amount}
										sourceCurrency={currencyCode}
										targetCurrency={cardCurrency}
										value={targetAmount}
									/>
								}
								time={
									<TimeField
										id="credit-purchase-time"
										label="Horário"
										name="credit-purchase-time"
										onValueChange={value => {
											timeEdited.current = true;
											setTime(value);
										}}
										placeholder="14:30"
										value={time}
									/>
								}
							/>
							{!purchase.isRefund &&
								!purchase.isStatementCharge &&
								!purchase.refinancedFromPurchaseId && (
									<RecurrenceLinkField
										current={
											purchase.recurrenceId
												? {
														date: purchase.recurrenceOccurrenceDate,
														recurrenceId: purchase.recurrenceId,
													}
												: null
										}
										date={purchase.purchaseDate}
										disabled={pending}
										onChange={setRecurrenceChange}
										target={{ ...purchase, id: purchaseRecordId, kind: "PURCHASE" }}
										value={recurrenceChange}
									/>
								)}
						</div>
					</DialogBody>
					<GlassDialogFooter>
						<Button onClick={() => onOpenChange(false)} size="xl" type="button" variant="outline">
							Descartar
						</Button>
						<Button
							disabled={
								pending ||
								(isDebt && !calculateDebtSplit(bookedTotal, debtSplit, cardCurrency)) ||
								totalAmount <= 0 ||
								(parsedTargetAmount !== null && !hasValidTargetAmount) ||
								!Number.isInteger(installments) ||
								installments < 1 ||
								installments > 48 ||
								!date
							}
							size="xl"
							type="submit"
						>
							{pending ? (
								<CatSpinner size={20} />
							) : (
								<LuCheck aria-hidden="true" className="size-4" />
							)}
							{pending ? "Salvando…" : "Salvar"}
						</Button>
					</GlassDialogFooter>
				</form>
			</GlassDialogContent>
		</Dialog>
	);
}
