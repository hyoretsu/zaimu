import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { decimalToUnits } from "@zaimu/finance/asset-amount";
import { isCryptoAsset } from "@zaimu/finance/money";
import { useEffect, useMemo, useRef, useState } from "react";
import { LuCheck, LuPencil } from "react-icons/lu";
import { DebtSplitEditor } from "@/components/debts";
import { RecurrenceLinkField } from "@/components/recurrences";
import { ownerKey, useOwnerLabel, writableRows } from "@/components/sharing";
import { useOwnerName } from "@/components/sharing/use-owner-name";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import {
	glassDialogBody,
	GlassDialogContent,
	GlassDialogFooter,
	GlassDialogHeader,
} from "@/components/ui/GlassDialog";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useLoanDisbursementIds } from "@/hooks/use-loan-disbursement-ids";
import type { DebtSplitInput, FinancialAccount, FinancialFee, Transaction } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { dataService } from "@/lib/dataService";
import { formatLocalTime } from "@/lib/date";
import { calculateDebtSplit, debtSplitToInput } from "@/lib/debt-split";
import {
	compareFinancialAccountsByOptionLabel,
	getFinancialAccountOptionLabel,
	getPointsConversion,
	getTransactionSourceAccounts,
} from "@/lib/financial-account";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { applyRecurrenceLink, type RecurrenceLinkChange } from "@/lib/recurrence-link";
import { getUpdatedStoreName } from "@/lib/store-name";
import { toast } from "@/lib/toast";
import { getTransactionFormAccounts } from "@/lib/transaction-form-accounts";
import { useAuthStore } from "@/stores/auth";
import { useCurrencyStore } from "@/stores/currency";
import {
	describeSides,
	isCryptoAccount,
	networkPayload,
	normalizeSides,
	sidesError,
} from "../../crypto-sides";
import { SwapAccountsButton } from "../../SwapAccountsButton";
import { TransactionDetailsFields } from "../../TransactionDetailsFields";

function validAssetAmount(value: string, code: string) {
	try {
		return decimalToUnits(value, code) > 0n;
	} catch {
		return false;
	}
}

function createDraft(transaction: Transaction) {
	const fees: FinancialFee[] = transaction.fees ?? [];
	return {
		amount: String(transaction.originalAmount ?? transaction.amount),
		currency: transaction.currency ?? "BRL",
		date: transaction.date.slice(0, 10),
		destinationAmount: transaction.destinationAmount == null ? "" : String(transaction.destinationAmount),
		destinationCurrency: transaction.destinationCurrency ?? "",
		destinationFinancialAccountId: transaction.destinationFinancialAccountId ?? "",
		destinationNetworkId: transaction.destinationNetworkId ?? "",
		fees,
		isHidden: transaction.isHidden ?? false,
		originFinancialAccountId: transaction.originFinancialAccountId ?? "",
		originNetworkId: transaction.originNetworkId ?? "",
		paymentAmount: transaction.paymentAmount == null ? "" : String(transaction.paymentAmount),
		paymentCreditCardId: transaction.paymentCreditCardId ?? "",
		storeName: transaction.storeName ?? "",
		tags: transaction.tags ?? [],
		time: formatLocalTime(transaction.time) ?? "",
		type: transaction.type,
	};
}

export function EditTransactionForm({
	account,
	onOpenChange,
	open,
	transaction,
}: {
	account?: FinancialAccount;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	transaction: Transaction | null;
}) {
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const [rawDraft, setDraft] = useState(() => (transaction ? createDraft(transaction) : null));
	const fiatFallback = useCurrencyStore(state => state.currency);
	const [isDebt, setIsDebt] = useState(Boolean(transaction?.debtSplit));
	const [debtSplit, setDebtSplit] = useState<DebtSplitInput>(() => ({
		...debtSplitToInput(transaction?.debtSplit),
		currency: transaction?.bookingCurrency ?? "BRL",
	}));
	const [description, setDescription] = useDebouncedInput(transaction?.description ?? "", () => undefined);
	const [recurrenceChange, setRecurrenceChange] = useState<RecurrenceLinkChange>(undefined);
	const ownerLabel = useOwnerLabel();
	const sharedOwnerName = useOwnerName(transaction?.counterpartOwnerId ?? "");
	const currentUserId = useAuthStore(state => state.user?.id);
	// A loan's disbursement credit is controlled by the contract: only descriptive fields are editable.
	const isLoanCredit = useLoanDisbursementIds().has(transaction?.id ?? "");
	const accountsQuery = useQuery({
		enabled: identity !== null && open,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const originAccount = accountsQuery.data?.find(item => item.id === rawDraft?.originFinancialAccountId);
	const destinationAccount = accountsQuery.data?.find(
		item => item.id === rawDraft?.destinationFinancialAccountId,
	);
	// Assets, networks and fees follow the chosen accounts: derived on render, never stored.
	const draft = useMemo(
		() => (rawDraft ? normalizeSides(rawDraft, originAccount, destinationAccount, fiatFallback) : null),
		[rawDraft, originAccount, destinationAccount, fiatFallback],
	);
	const payableStatementsQuery = useQuery({
		enabled: identity !== null && open && draft?.type === "EXPENSE",
		queryFn: () => dataService.creditCards.getAll(),
		queryKey: queryKeys.creditCards.list(identity!),
	});

	const initializedTransaction = useRef<string | null>(null);
	useEffect(() => {
		if (!open) {
			initializedTransaction.current = null;
			return;
		}
		if (!transaction || initializedTransaction.current === transaction.id) return;
		initializedTransaction.current = transaction.id;
		setDraft(createDraft(transaction));
		setRecurrenceChange(undefined);
		setIsDebt(Boolean(transaction.debtSplit));
		setDebtSplit({
			...debtSplitToInput(transaction.debtSplit),
			currency: transaction.bookingCurrency ?? "BRL",
		});
		setDescription(transaction.description ?? "");
	}, [open, setDescription, transaction]);

	const update = useMutation({
		meta: { cacheOperations: ["transaction", "recurring"] },
		mutationFn: async ({
			transaction,
			draft,
			isDebt,
			debtSplit,
			description,
			recurrenceChange,
		}: {
			recurrenceChange: RecurrenceLinkChange;
			transaction: Transaction;
			draft: ReturnType<typeof createDraft>;
			isDebt: boolean;
			debtSplit: DebtSplitInput;
			description: string;
		}) => {
			const storeName = getUpdatedStoreName(
				transaction.storeName,
				draft.type === "EXPENSE" ? draft.storeName : null,
			);
			const updated = await dataService.transactions.update(
				transaction.id,
				isLoanCredit
					? {
							description: description.trim(),
							isHidden: draft.isHidden,
							tags: draft.tags,
							time: draft.time || null,
						}
					: {
							amount: isCryptoAsset(draft.currency)
								? draft.amount
								: Number.parseFloat(draft.amount),
							bookingCurrency: isCryptoAsset(draft.currency)
								? draft.currency
								: (transaction.bookingCurrency ?? draft.currency),
							currency: draft.currency,
							date: draft.date,
							debtSplit: isDebt && !isCryptoAsset(draft.currency) ? debtSplit : null,
							description: description.trim(),
							...networkPayload(draft),
							destinationAmount:
								draft.type === "TRANSFER" &&
								draft.destinationAmount &&
								(pointsConversion.counterpart !== null ||
									(draft.destinationCurrency || draft.currency) !== draft.currency)
									? isCryptoAsset(draft.destinationCurrency || draft.currency)
										? draft.destinationAmount
										: Number(draft.destinationAmount)
									: undefined,
							destinationCurrency: draft.destinationCurrency || draft.currency,
							destinationFinancialAccountId: draft.destinationFinancialAccountId || null,
							fees: draft.fees,
							isHidden: draft.isHidden,
							originFinancialAccountId: draft.originFinancialAccountId || null,
							paymentAmount:
								draft.paymentCreditCardId && draft.paymentAmount
									? Number(draft.paymentAmount)
									: undefined,
							paymentCreditCardId: draft.paymentCreditCardId || null,
							...(storeName !== undefined && { storeName }),
							tags: draft.tags,
							time: draft.time || null,
							type: draft.type,
						},
			);
			if (!isLoanCredit)
				await applyRecurrenceLink({
					change: recurrenceChange,
					current: transaction.recurrenceId
						? {
								date: transaction.recurrenceOccurrenceDate,
								recurrenceId: transaction.recurrenceId,
							}
						: null,
					kind: "TRANSACTION",
					recordId: transaction.id,
				});
			return updated;
		},
		onError: (error, variables, context) => {
			toast.dismiss(context?.toastId);
			toast.error(error.message, {
				action: { label: "Tentar novamente", onClick: () => update.mutate(variables) },
			});
		},
		onMutate: () => {
			onOpenChange(false);
			return { toastId: toast.loading("Salvando transação…") };
		},
		onSuccess: async (_, __, context) => {
			toast.success("Transação atualizada.", { id: context?.toastId, position: "bottom-right" });
		},
	});

	if (!transaction || !draft) return null;
	const sides = describeSides(draft.type, originAccount, destinationAccount);
	const sidesMessage = sidesError(draft, originAccount, destinationAccount);
	const originIsCrypto = sides.originCrypto;
	const writableAccounts = writableRows(accountsQuery.data ?? []);
	// A transfer may span accounts of two people: the backend keeps it as two linked rows, one per ledger.
	const balanceDestinationAccounts = writableAccounts
		.filter(account => account.type !== "CREDIT_CARD")
		.toSorted(compareFinancialAccountsByOptionLabel);
	// A linked one-sided transfer keeps the other person's side. Only the person who linked it may point it at
	// another account; everyone else sees that side read-only.
	const partnerId = transaction.counterpartFinancialAccountId ?? "";
	const linkedSide =
		draft.type === "TRANSFER" && partnerId
			? !draft.originFinancialAccountId
				? "origin"
				: !draft.destinationFinancialAccountId
					? "destination"
					: null
			: null;
	const canRelink = !transaction.linkedByUserId || transaction.linkedByUserId === currentUserId;
	const lockedSide = canRelink ? null : linkedSide;
	// Money sent to another person's account is owed back by them, so only the sending row takes a debt.
	// The account list follows the active view, so another person's account may be missing from it while the
	// transfer still points at it: once the list has loaded, an unlisted account counts as theirs.
	const sideOwner = (accountId: string, listed: FinancialAccount | undefined) =>
		listed || !accountId || !accountsQuery.data ? ownerKey(listed) : `unlisted:${accountId}`;
	const sentToAnotherPerson =
		draft.type === "TRANSFER" &&
		Boolean(draft.originFinancialAccountId) &&
		(linkedSide === "destination" ||
			(Boolean(draft.destinationFinancialAccountId) &&
				sideOwner(draft.originFinancialAccountId, originAccount) !==
					sideOwner(draft.destinationFinancialAccountId, destinationAccount)));
	const debtApplies = draft.type !== "TRANSFER" || sentToAnotherPerson;
	const partnerAccount = accountsQuery.data?.find(item => item.id === partnerId);
	const partnerOption = {
		label: partnerAccount
			? ownerLabel(getFinancialAccountOptionLabel(partnerAccount), partnerAccount)
			: transaction.counterpartOwnerName || sharedOwnerName,
		value: partnerId,
	};
	const withPartnerIfLinked = <T extends { value: string }>(options: T[]) =>
		linkedSide === "destination" ? withPartner(options) : options;
	const withPartner = <T extends { value: string }>(options: T[]) =>
		partnerId && !options.some(option => option.value === partnerId)
			? [...options, partnerOption as unknown as T]
			: options;
	const pointsConversion = getPointsConversion({
		destination: accountsQuery.data?.find(item => item.id === draft.destinationFinancialAccountId),
		hasCard: Boolean(draft.paymentCreditCardId),
		origin: accountsQuery.data?.find(item => item.id === draft.originFinancialAccountId),
		type: draft.type,
	});
	const counterpartValue =
		pointsConversion.counterpart === "payment" ? draft.paymentAmount : draft.destinationAmount;
	const incomeDestinationAccounts = writableAccounts
		.filter(account => account.type !== "CREDIT_CARD")
		.toSorted(compareFinancialAccountsByOptionLabel);
	const sourceAccounts = getTransactionSourceAccounts(writableAccounts)
		.filter(account => !draft.paymentCreditCardId || !isCryptoAccount(account))
		.filter(
			account =>
				draft.type !== "TRANSFER" ||
				account.id !== draft.destinationFinancialAccountId ||
				isCryptoAccount(account),
		)
		.toSorted(compareFinancialAccountsByOptionLabel);
	const primaryAccounts = draft.type === "INCOME" ? incomeDestinationAccounts : sourceAccounts;
	const primaryAccountId =
		draft.type === "INCOME" ? draft.destinationFinancialAccountId : draft.originFinancialAccountId;
	const primaryAccountOptions = primaryAccounts.map(account => ({
		label: ownerLabel(getFinancialAccountOptionLabel(account), account),
		value: account.id,
	}));
	if (primaryAccountId && !primaryAccountOptions.some(option => option.value === primaryAccountId)) {
		primaryAccountOptions.unshift({
			label:
				(draft.type === "INCOME" ? transaction.destinationName : transaction.originName) ||
				"Conta atual",
			value: primaryAccountId,
		});
	}
	const paymentCardOptions = writableRows(payableStatementsQuery.data ?? []).map(card => ({
		label: ownerLabel(getCreditCardDisplayName(card), card),
		value: card.id,
	}));
	if (
		draft.paymentCreditCardId &&
		!paymentCardOptions.some(option => option.value === draft.paymentCreditCardId)
	) {
		paymentCardOptions.unshift({
			label: transaction.creditCardName || "Cartão atual",
			value: draft.paymentCreditCardId,
		});
	}

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<GlassDialogContent>
				<GlassDialogHeader
					description="Altere os dados da movimentação."
					icon={<LuPencil className="size-[18px]" />}
					title="Editar transação"
				/>
				<DialogBody className="m-0 min-h-0 flex-1">
					<div className={glassDialogBody}>
						<div>
							<div className="grid min-w-0 grid-cols-1 gap-3.5">
								<TransactionDetailsFields
									amount={draft.amount}
									amountIsPoints={pointsConversion.amountIsPoints}
									appearance="glass"
									bookingCurrency={draft.currency}
									counterpart={pointsConversion.counterpart}
									counterpartCurrency={
										pointsConversion.counterpart === "payment"
											? (transaction.paymentCurrency ?? undefined)
											: draft.destinationCurrency || draft.currency
									}
									counterpartIsPoints={pointsConversion.counterpartIsPoints}
									counterpartValue={counterpartValue}
									cryptoSides={{
										assetKind: sides.assetKind,
										destinationAssetKind: sides.destinationAssetKind,
										destinationNetwork:
											sides.destinationCrypto && draft.type === "TRANSFER"
												? {
														label: "Rede de destino",
														onChange: destinationNetworkId =>
															setDraft(current =>
																current
																	? { ...current, destinationNetworkId }
																	: current,
															),
														value: draft.destinationNetworkId,
													}
												: undefined,
										feeAssetKind: sides.feeAssetKind,
										feeDefaultNetworkId: draft.originNetworkId || undefined,
										originNetwork:
											draft.type === "INCOME" && sides.destinationCrypto
												? {
														label: "Rede",
														onChange: destinationNetworkId =>
															setDraft(current =>
																current
																	? { ...current, destinationNetworkId }
																	: current,
															),
														value: draft.destinationNetworkId,
													}
												: sides.originCrypto
													? {
															label:
																draft.type === "TRANSFER"
																	? "Rede de origem"
																	: "Rede",
															onChange: originNetworkId =>
																setDraft(current =>
																	current
																		? { ...current, originNetworkId }
																		: current,
																),
															value: draft.originNetworkId,
														}
													: undefined,
									}}
									currencyCode={draft.currency}
									date={draft.date}
									description={description}
									destinationAmount={draft.destinationAmount}
									fees={draft.fees}
									isHidden={draft.isHidden}
									lockContractFields={isLoanCredit}
									onAmountChange={amount =>
										setDraft(current => (current ? { ...current, amount } : current))
									}
									onCounterpartChange={value =>
										setDraft(
											current =>
												current &&
												(pointsConversion.counterpart === "payment"
													? { ...current, paymentAmount: value }
													: { ...current, destinationAmount: value }),
										)
									}
									onCurrencyChange={currency =>
										setDraft(current => (current ? { ...current, currency } : current))
									}
									onDateChange={date =>
										setDraft(current => (current ? { ...current, date } : current))
									}
									onDescriptionChange={setDescription}
									onDestinationAmountChange={
										draft.type === "TRANSFER"
											? destinationAmount =>
													setDraft(current =>
														current ? { ...current, destinationAmount } : current,
													)
											: undefined
									}
									onDestinationCurrencyChange={
										draft.type === "TRANSFER"
											? destinationCurrency =>
													setDraft(current =>
														current
															? { ...current, destinationCurrency }
															: current,
													)
											: undefined
									}
									onFeesChange={fees =>
										setDraft(current => (current ? { ...current, fees } : current))
									}
									onIsHiddenChange={isHidden =>
										setDraft(current => (current ? { ...current, isHidden } : current))
									}
									onPaymentAmountChange={value =>
										setDraft(current => current && { ...current, paymentAmount: value })
									}
									onStoreNameChange={storeName =>
										setDraft(current => (current ? { ...current, storeName } : current))
									}
									onTagsChange={tags =>
										setDraft(current => (current ? { ...current, tags } : current))
									}
									onTimeChange={time =>
										setDraft(current => (current ? { ...current, time } : current))
									}
									onTypeChange={type => {
										if (type === "YIELD") return;
										if (type === "TRANSFER") setIsDebt(false);
										setDraft(current =>
											current
												? {
														...current,
														...getTransactionFormAccounts(current, type),
														paymentCreditCardId:
															type === "EXPENSE"
																? current.paymentCreditCardId
																: "",
														type,
													}
												: current,
										);
									}}
									paymentAmount={draft.paymentAmount}
									paymentCurrency={
										payableStatementsQuery.data?.find(
											item => item.id === draft.paymentCreditCardId,
										)?.currency
									}
									showStore={draft.type === "EXPENSE"}
									storeName={draft.storeName}
									tags={draft.tags}
									time={draft.time}
									type={draft.type}
								/>
								{draft.type === "EXPENSE" && !originIsCrypto ? (
									<CustomSelect
										autoSelectSingle={false}
										disabled={payableStatementsQuery.isPending}
										label="Cartão para pagar"
										onValueChange={paymentCreditCardId => {
											setDraft(current =>
												current
													? {
															...current,
															paymentCreditCardId,
														}
													: current,
											);
											setIsDebt(false);
										}}
										options={paymentCardOptions}
										placeholder="Nenhum cartão selecionado"
										searchable
										value={draft.paymentCreditCardId}
										variant="glass"
									/>
								) : null}
								{debtApplies && !isLoanCredit ? (
									<div className="grid gap-3 p-3" data-slot="glass-group">
										<CheckboxField
											checkboxProps={{
												checked: isDebt,
												disabled: isCryptoAsset(draft.currency),
												id: "edit-transaction-is-debt",
												onCheckedChange: checked => {
													setIsDebt(checked === true);
												},
											}}
										>
											<span>Esta movimentação é de uma dívida</span>
										</CheckboxField>
										{isCryptoAsset(draft.currency) && (
											<p className="text-muted-foreground text-sm">
												Rateios de dívidas exigem moeda fiduciária.
											</p>
										)}
										{isDebt && !isCryptoAsset(draft.currency) ? (
											<DebtSplitEditor
												amount={
													Number(draft.amount) *
													Number(transaction.exchangeRate ?? 1)
												}
												currencyCode={transaction.bookingCurrency ?? "BRL"}
												onChange={value =>
													setDebtSplit({
														...value,
														currency: transaction.bookingCurrency ?? "BRL",
													})
												}
												ownerId={ownerKey(transaction) || undefined}
												showParticipantDescriptions={draft.type === "EXPENSE"}
												value={debtSplit}
											/>
										) : null}
									</div>
								) : null}
								{accountsQuery.isPending ||
								primaryAccountOptions.length > 0 ||
								linkedSide === "origin" ? (
									<CustomSelect
										disabled={
											accountsQuery.isPending ||
											accountsQuery.isError ||
											isLoanCredit ||
											lockedSide === "origin"
										}
										label={
											draft.type === "INCOME" ? "Conta de destino" : "Conta de origem"
										}
										onValueChange={accountId => {
											const assets = accountsQuery.data?.find(
												item => item.id === accountId,
											)?.assets;
											const currency =
												assets?.length === 1 ? assets[0].assetCode : undefined;
											setDraft(current =>
												current
													? current.type === "INCOME"
														? {
																...current,
																...(currency && { currency }),
																destinationFinancialAccountId: accountId,
															}
														: {
																...current,
																...(currency && { currency }),
																destinationFinancialAccountId:
																	current.type === "TRANSFER"
																		? account && accountId !== account.id
																			? account.id
																			: current.destinationFinancialAccountId ===
																						accountId &&
																				  !isCryptoAccount(
																						accountsQuery.data?.find(
																							item =>
																								item.id ===
																								accountId,
																						),
																				  )
																				? ""
																				: current.destinationFinancialAccountId
																		: current.destinationFinancialAccountId,
																originFinancialAccountId: accountId,
															}
													: current,
											);
										}}
										options={
											lockedSide === "origin"
												? [partnerOption]
												: linkedSide === "origin"
													? withPartner(primaryAccountOptions)
													: primaryAccountOptions
										}
										placeholder="Selecione a conta"
										required
										searchable
										value={
											linkedSide === "origin"
												? primaryAccountId || partnerId
												: primaryAccountId
										}
										variant="glass"
									/>
								) : null}
								{draft.type === "TRANSFER" &&
								!account &&
								!isLoanCredit &&
								draft.originFinancialAccountId &&
								draft.destinationFinancialAccountId ? (
									<SwapAccountsButton
										onSwap={() =>
											setDraft(current =>
												current
													? {
															...current,
															destinationFinancialAccountId:
																current.originFinancialAccountId,
															destinationNetworkId: current.originNetworkId,
															originFinancialAccountId:
																current.destinationFinancialAccountId,
															originNetworkId: current.destinationNetworkId,
														}
													: current,
											)
										}
									/>
								) : null}
								{draft.type === "TRANSFER" &&
								(accountsQuery.isPending ||
									balanceDestinationAccounts.length > 0 ||
									draft.destinationFinancialAccountId ||
									lockedSide === "destination") ? (
									<CustomSelect
										disabled={
											accountsQuery.isPending ||
											accountsQuery.isError ||
											lockedSide === "destination"
										}
										label="Conta de destino"
										onValueChange={destinationFinancialAccountId =>
											setDraft(current =>
												current
													? {
															...current,
															destinationFinancialAccountId,
															originFinancialAccountId:
																account &&
																destinationFinancialAccountId !== account.id
																	? account.id
																	: current.originFinancialAccountId,
														}
													: current,
											)
										}
										options={
											lockedSide === "destination"
												? [partnerOption]
												: withPartnerIfLinked([
														...balanceDestinationAccounts
															.filter(
																account =>
																	account.id !==
																		draft.originFinancialAccountId ||
																	isCryptoAccount(account),
															)
															.map(account => ({
																label: ownerLabel(
																	getFinancialAccountOptionLabel(account),
																	account,
																),
																value: account.id,
															})),
														...(draft.destinationFinancialAccountId &&
														!balanceDestinationAccounts.some(
															account =>
																account.id ===
																draft.destinationFinancialAccountId,
														)
															? [
																	{
																		label:
																			transaction.destinationName ||
																			"Conta atual",
																		value: draft.destinationFinancialAccountId,
																	},
																]
															: []),
													])
										}
										placeholder="Selecione o destino"
										required
										searchable
										value={
											linkedSide === "destination"
												? draft.destinationFinancialAccountId || partnerId
												: draft.destinationFinancialAccountId
										}
										variant="glass"
									/>
								) : null}
								{sidesMessage && (originIsCrypto || sides.destinationCrypto) ? (
									<p className="text-muted-foreground text-xs" role="status">
										{sidesMessage}
									</p>
								) : null}
							</div>
						</div>
						{!transaction.isRefund && !isLoanCredit && (
							<RecurrenceLinkField
								appearance="flow"
								current={
									transaction.recurrenceId
										? {
												date: transaction.recurrenceOccurrenceDate,
												recurrenceId: transaction.recurrenceId,
											}
										: null
								}
								date={draft.date}
								disabled={update.isPending}
								onChange={setRecurrenceChange}
								target={{ ...transaction, kind: "TRANSACTION" }}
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
							!validAssetAmount(draft.amount, draft.currency) ||
							(isCryptoAsset(draft.currency) &&
								!!draft.paymentCreditCardId &&
								!draft.paymentAmount) ||
							(pointsConversion.counterpart !== null &&
								!/^[+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(counterpartValue)) ||
							(draft.type === "TRANSFER" &&
								draft.destinationCurrency !== "" &&
								draft.destinationCurrency !== draft.currency &&
								!validAssetAmount(
									draft.destinationAmount,
									draft.destinationCurrency || draft.currency,
								)) ||
							draft.fees.some(
								fee =>
									!fee.name.trim() || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(fee.amount)),
							) ||
							(!primaryAccountId && !partnerId) ||
							sidesMessage !== null ||
							(isDebt && debtApplies && isCryptoAsset(draft.currency)) ||
							(isDebt &&
								debtApplies &&
								!isCryptoAsset(draft.currency) &&
								!calculateDebtSplit(
									Number(draft.amount) * Number(transaction.exchangeRate ?? 1),
									debtSplit,
									transaction.bookingCurrency ?? "BRL",
								)) ||
							(draft.type === "TRANSFER" &&
								!draft.destinationFinancialAccountId &&
								!partnerId) ||
							update.isPending
						}
						onClick={event => {
							const dialog = event.currentTarget.closest('[role="dialog"]');
							const raw = (id: string) =>
								dialog?.querySelector<HTMLInputElement>(`#${id}-raw`)?.value;
							const rawAmount = raw("transaction-amount");
							const submittedDraft = {
								...draft,
								amount: rawAmount ?? draft.amount,
								destinationAmount:
									raw("transaction-destination-amount") ??
									(pointsConversion.counterpart !== "payment"
										? raw("transaction-counterpart-amount")
										: undefined) ??
									draft.destinationAmount,
								fees: draft.fees.map((fee, index) => ({
									...fee,
									amount: raw(`fee-amount-${index}`) ?? fee.amount,
								})),
								paymentAmount:
									(pointsConversion.counterpart === "payment"
										? raw("transaction-counterpart-amount")
										: undefined) ?? draft.paymentAmount,
							};
							update.mutate({
								debtSplit,
								description,
								draft: submittedDraft,
								isDebt: isDebt && debtApplies,
								recurrenceChange,
								transaction,
							});
						}}
						size="xl"
						type="button"
						variant="default"
					>
						{update.isPending ? (
							<CatSpinner />
						) : (
							<LuCheck aria-hidden="true" className="size-4" />
						)}
						{update.isPending ? "Salvando…" : "Salvar"}
					</Button>
				</GlassDialogFooter>
			</GlassDialogContent>
		</Dialog>
	);
}
