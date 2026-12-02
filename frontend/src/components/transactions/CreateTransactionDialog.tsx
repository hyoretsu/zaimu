import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { decimalToUnits } from "@zaimu/finance/asset-amount";
import { isCryptoAsset } from "@zaimu/finance/money";
import { useEffect, useMemo, useRef, useState } from "react";
import { DebtSplitEditor } from "@/components/debts";
import { RecurrenceLinkField } from "@/components/recurrences";
import { isForeign, ownerKey, sameOwnerRows, useOwnerLabel, writableRows } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { useIncomingShares } from "@/hooks/use-data-shares";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useDialogCloseReset } from "@/hooks/use-dialog-close-reset";
import { primaryCurrency } from "@/lib/account-assets";
import type { DebtSplitInput, FinancialAccount, FinancialFee, Transaction } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { activeCurrency } from "@/lib/currency-context";
import { dataService } from "@/lib/dataService";
import { getCurrentLocalTime, getLocalDateKey } from "@/lib/date";
import { calculateDebtSplit } from "@/lib/debt-split";
import {
	compareFinancialAccountsByOptionLabel,
	getFinancialAccountOptionLabel,
	getPointsConversion,
	getTransactionSourceAccounts,
} from "@/lib/financial-account";
import { loanContractService } from "@/lib/loan-contract-service";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { applyRecurrenceLink, type RecurrenceLinkChange } from "@/lib/recurrence-link";
import { toast } from "@/lib/toast";
import { getTransactionFormAccounts } from "@/lib/transaction-form-accounts";
import { useAuthStore } from "@/stores/auth";
import { useCurrencyStore } from "@/stores/currency";
import { describeSides, isCryptoAccount, networkPayload, normalizeSides, sidesError } from "./crypto-sides";
import { SwapAccountsButton } from "./SwapAccountsButton";
import { TransactionDetailsFields } from "./TransactionDetailsFields";

function validAssetAmount(value: string, code: string) {
	try {
		return decimalToUnits(value, code) > 0n;
	} catch {
		return false;
	}
}

const initialDraft = (account?: FinancialAccount) => ({
	amount: "",
	currency:
		account?.assets?.length === 1
			? account.assets[0].assetCode
			: (primaryCurrency(account) ?? activeCurrency()),
	date: getLocalDateKey(),
	destinationAmount: "",
	destinationCurrency: "",
	destinationFinancialAccountId: "",
	destinationNetworkId: "",
	fees: [] as FinancialFee[],
	isHidden: false,
	originFinancialAccountId: "",
	originNetworkId: "",
	paymentAmount: "",
	paymentCreditCardId: "",
	storeName: "",
	tags: [] as string[],
	time: getCurrentLocalTime(),
	type: (account && account.type !== "CHECKING" ? "TRANSFER" : "EXPENSE") as Transaction["type"] | "YIELD",
});

interface CreateTransactionInput {
	debtSplit: DebtSplitInput;
	description: string;
	draft: ReturnType<typeof initialDraft>;
	isDebt: boolean;
	loanId?: string;
	recurrenceChange: RecurrenceLinkChange;
}

export function CreateTransactionDialog({
	account,
	onOpenChange,
	open,
}: {
	account?: FinancialAccount;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const [rawDraft, setDraft] = useState(() => initialDraft(account));
	const primaryInitialized = useRef(false);
	const currencyExplicit = useRef(false);
	const effectiveCurrency = useCurrencyStore(state => state.currency);
	const [isDebt, setIsDebt] = useState(false);
	const [loanId, setLoanId] = useState("");
	const [debtSplit, setDebtSplit] = useState<DebtSplitInput>({
		mode: "SHARES",
		ownerShares: null,
		participants: [{ debtPersonId: "", shares: 1 }],
	});
	const [description, setDescription] = useDebouncedInput("", () => undefined);
	useEffect(() => {
		if (!open) return;
		setDraft(current => {
			const isSavingsDestination = account?.type === "SAVINGS" && current.type === "TRANSFER";
			return {
				...current,
				currency:
					!current.amount && !currencyExplicit.current
						? account?.assets?.length === 1
							? account.assets[0].assetCode
							: (primaryCurrency(account) ?? current.currency)
						: current.currency,
				destinationFinancialAccountId: isSavingsDestination
					? account.id
					: current.destinationFinancialAccountId,
				originFinancialAccountId: isSavingsDestination
					? current.originFinancialAccountId === account.id
						? ""
						: current.originFinancialAccountId
					: (account?.id ?? current.originFinancialAccountId),
				time: getCurrentLocalTime(),
			};
		});
	}, [account?.id, open]);
	const ownerLabel = useOwnerLabel();
	const incomingShares = useIncomingShares();
	const accountsQuery = useQuery({
		enabled: identity !== null && open,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	useEffect(() => {
		if (!open) {
			primaryInitialized.current = false;
			return;
		}
		if (!accountsQuery.data || primaryInitialized.current) return;
		primaryInitialized.current = true;
		const primary = accountsQuery.data.find(
			candidate => candidate.isPrimary && ["CHECKING", "CASH"].includes(candidate.type),
		);
		if (!account && primary)
			setDraft(current =>
				current.type === "EXPENSE" && !current.originFinancialAccountId
					? { ...current, originFinancialAccountId: primary.id }
					: current,
			);
	}, [open, accountsQuery.data, account]);
	const findAccount = (id: string) =>
		accountsQuery.data?.find(item => item.id === id) ?? (account?.id === id ? account : undefined);
	const originAccountId =
		account && rawDraft.type !== "TRANSFER" ? account.id : rawDraft.originFinancialAccountId;
	const destinationAccountId =
		account && rawDraft.type !== "TRANSFER" ? account.id : rawDraft.destinationFinancialAccountId;
	const originAccount = findAccount(originAccountId);
	const destinationAccount = findAccount(destinationAccountId);
	const debtOwnerId = ownerKey(originAccount) || ownerKey(destinationAccount) || undefined;
	// Assets, networks and fees follow the chosen accounts: derived on render, never stored.
	const draft = useMemo(
		() => normalizeSides(rawDraft, originAccount, destinationAccount, effectiveCurrency),
		[rawDraft, originAccount, destinationAccount, effectiveCurrency],
	);
	const sides = describeSides(draft.type, originAccount, destinationAccount);
	const sidesMessage = sidesError(draft, originAccount, destinationAccount);
	const originIsCrypto = sides.originCrypto;
	const payableStatementsQuery = useQuery({
		enabled: identity !== null && open && draft.type === "EXPENSE",
		queryFn: () => dataService.creditCards.getAll(),
		queryKey: queryKeys.creditCards.list(identity!),
	});
	const writableAccounts = writableRows(accountsQuery.data ?? []);
	const balanceDestinationAccounts = writableAccounts
		.filter(account => account.type !== "CREDIT_CARD" && account.type !== "REWARDS")
		.filter(account => !isCryptoAccount(account))
		.toSorted(compareFinancialAccountsByOptionLabel);
	const transferOriginAccount = writableAccounts.find(
		item => item.id === (account?.id ?? draft.originFinancialAccountId),
	);
	// Transfers may target accounts other people shared with the user; those become an expense plus an income.
	const transferDestinationAccounts = writableAccounts
		.filter(account => account.type !== "CREDIT_CARD")
		.toSorted(compareFinancialAccountsByOptionLabel);
	const incomeDestinationAccounts = writableAccounts
		.filter(account => account.type !== "CREDIT_CARD")
		.toSorted(compareFinancialAccountsByOptionLabel);
	// Card payments are fiat-only; a crypto account may be both sides of a bridge.
	const sourceAccounts = getTransactionSourceAccounts(writableAccounts)
		.filter(account => !draft.paymentCreditCardId || !isCryptoAccount(account))
		.filter(
			account =>
				draft.type !== "TRANSFER" ||
				account.id !== draft.destinationFinancialAccountId ||
				isCryptoAccount(account),
		)
		.toSorted(compareFinancialAccountsByOptionLabel);
	const transferDestination = writableAccounts.find(
		item => item.id === draft.destinationFinancialAccountId,
	);
	const sharedTransferOwner =
		draft.type === "TRANSFER" &&
		transferOriginAccount &&
		transferDestination &&
		ownerKey(transferOriginAccount) !== ownerKey(transferDestination)
			? (incomingShares.find(
					share =>
						share.ownerId ===
						ownerKey(
							isForeign(transferDestination) ? transferDestination : transferOriginAccount,
						),
				)?.ownerName ?? "Outra pessoa")
			: undefined;
	const primaryAccounts =
		draft.type === "INCOME"
			? incomeDestinationAccounts
			: draft.type === "YIELD"
				? balanceDestinationAccounts
				: sourceAccounts;
	const selectedStatement = payableStatementsQuery.data?.find(
		item => item.id === draft.paymentCreditCardId,
	);
	const primaryAccountId =
		draft.type === "INCOME" || draft.type === "YIELD"
			? (account?.id ?? draft.destinationFinancialAccountId)
			: draft.type === "TRANSFER"
				? draft.originFinancialAccountId
				: (account?.id ?? draft.originFinancialAccountId);
	const pointsConversion = getPointsConversion({
		destination: accountsQuery.data?.find(item => item.id === draft.destinationFinancialAccountId),
		hasCard: Boolean(draft.paymentCreditCardId),
		origin: accountsQuery.data?.find(item => item.id === (account?.id ?? draft.originFinancialAccountId)),
		type: draft.type,
	});
	const counterpartValue =
		pointsConversion.counterpart === "payment" ? draft.paymentAmount : draft.destinationAmount;
	useEffect(() => {
		if (!open) return;
		const currency =
			(account?.assets?.length === 1 ? account.assets[0].assetCode : primaryCurrency(account)) ??
			(() => {
				const selected = accountsQuery.data?.find(item => item.id === primaryAccountId);
				return selected?.assets?.length === 1
					? selected.assets[0].assetCode
					: primaryCurrency(selected);
			})() ??
			effectiveCurrency;
		setDraft(current =>
			current.amount || currencyExplicit.current || current.currency === currency
				? current
				: { ...current, currency },
		);
	}, [
		open,
		account?.assets,
		account?.yieldCurrency,
		accountsQuery.data,
		primaryAccountId,
		effectiveCurrency,
	]);
	const reset = () => {
		currencyExplicit.current = false;
		setDraft(initialDraft(account));
		setDescription("");
		setIsDebt(false);
		setLoanId("");
		setDebtSplit({ mode: "SHARES", ownerShares: null, participants: [{ debtPersonId: "", shares: 1 }] });
	};
	useDialogCloseReset(open, reset);
	const [recurrenceChange, setRecurrenceChange] = useState<RecurrenceLinkChange>(undefined);
	const handleOpenChange = (nextOpen: boolean) => {
		if (!nextOpen) setRecurrenceChange(undefined);
		onOpenChange(nextOpen);
	};
	const loansQuery = useQuery({
		enabled:
			identity !== null && open && draft.type === "EXPENSE" && !useAuthStore.getState().isGuestMode,
		queryFn: () => dataService.loans.getAll(),
		queryKey: queryKeys.loans.list(identity!),
	});
	// The receipt is written on the loan, so only offer loans the user can edit, owned by the expense's owner.
	const payableLoans = sameOwnerRows(
		writableRows(loansQuery.data ?? []).filter(loan => (loan.remainingInstallments ?? 0) > 0),
		accountsQuery.data?.find(item => item.id === (account?.id ?? draft.originFinancialAccountId)),
	);
	const create = useMutation({
		meta: { cacheOperations: ["yield", "transaction", "recurring"] },
		mutationFn: async ({
			debtSplit,
			description,
			draft,
			isDebt,
			loanId,
			recurrenceChange,
		}: CreateTransactionInput) => {
			const finish = async (transaction: Transaction) => {
				await applyRecurrenceLink({
					change: recurrenceChange,
					kind: "TRANSACTION",
					recordId: transaction.id,
				});
				return { statement: null, transaction };
			};
			const amount = isCryptoAsset(draft.currency) ? draft.amount : Number.parseFloat(draft.amount);
			const originFinancialAccountId =
				account && draft.type !== "TRANSFER" ? account.id : draft.originFinancialAccountId;
			const destinationFinancialAccountId =
				account && draft.type !== "TRANSFER" ? account.id : draft.destinationFinancialAccountId;
			if (draft.type === "YIELD") {
				return dataService.accountYields.create({
					amount: Number(amount),
					date: draft.date,
					financialAccountId: destinationFinancialAccountId,
					isHidden: draft.isHidden,
					time: draft.time || null,
				});
			}
			const sharedDestination = accountsQuery.data?.find(
				item => item.id === destinationFinancialAccountId,
			);
			const sharedOrigin = accountsQuery.data?.find(item => item.id === originFinancialAccountId);
			// A transfer never spans owners: record the outflow on one side and the inflow on the other.
			if (
				draft.type === "TRANSFER" &&
				sharedDestination &&
				sharedOrigin &&
				ownerKey(sharedDestination) !== ownerKey(sharedOrigin)
			) {
				const common = {
					date: draft.date,
					description: description.trim() || undefined,
					fees: [] as FinancialFee[],
					isHidden: draft.isHidden,
					tags: draft.tags,
					time: draft.time || null,
				};
				const incomeCurrency = draft.destinationCurrency || draft.currency;
				const incomeAmount =
					draft.destinationAmount && incomeCurrency !== draft.currency
						? isCryptoAsset(incomeCurrency)
							? draft.destinationAmount
							: Number(draft.destinationAmount)
						: amount;
				const expense = await dataService.transactions.create({
					...common,
					amount,
					bookingCurrency: primaryCurrency(sharedOrigin) ?? draft.currency,
					currency: draft.currency,
					fees: draft.fees,
					originFinancialAccountId,
					originNetworkId: draft.originNetworkId || null,
					type: "EXPENSE",
				});
				try {
					const income = await dataService.transactions.create({
						...common,
						amount: incomeAmount,
						bookingCurrency: primaryCurrency(sharedDestination) ?? incomeCurrency,
						currency: incomeCurrency,
						destinationFinancialAccountId,
						destinationNetworkId: draft.destinationNetworkId || null,
						type: "INCOME",
					});
					return finish(income);
				} catch (error) {
					await dataService.transactions.delete(expense.id).catch(() => undefined);
					throw error;
				}
			}
			const transaction = await dataService.transactions.create({
				amount,
				bookingCurrency: isCryptoAsset(draft.currency)
					? draft.currency
					: (primaryCurrency(
							accountsQuery.data?.find(
								item =>
									item.id ===
									(draft.type === "INCOME"
										? destinationFinancialAccountId
										: originFinancialAccountId),
							),
						) ?? draft.currency),
				currency: draft.currency,
				date: draft.date,
				debtSplit: isDebt && !isCryptoAsset(draft.currency) ? debtSplit : undefined,
				description: description.trim() || undefined,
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
				destinationFinancialAccountId:
					draft.type === "INCOME" || draft.type === "TRANSFER"
						? destinationFinancialAccountId || undefined
						: undefined,
				fees: draft.fees,
				isHidden: draft.isHidden,
				originFinancialAccountId:
					draft.type === "INCOME" ? undefined : originFinancialAccountId || undefined,
				paymentAmount:
					draft.paymentCreditCardId && draft.paymentAmount
						? Number(draft.paymentAmount)
						: undefined,
				paymentCreditCardId: draft.paymentCreditCardId || undefined,
				storeName: draft.type === "EXPENSE" ? draft.storeName.trim() || undefined : undefined,
				tags: draft.tags,
				time: draft.time || null,
				type: draft.type,
			});
			// The expense stays the cash movement; the loan receipt just references it.
			if (loanId) await loanContractService.associateTransaction(loanId, transaction.id);
			return finish(transaction);
		},
		onError: (error, variables, context) => {
			toast.dismiss(context?.toastId);
			toast.error(error.message, {
				action: { label: "Tentar novamente", onClick: () => create.mutate(variables) },
			});
		},
		onMutate: () => {
			handleOpenChange(false);
			return {
				toastId: toast.loading("Salvando transação…"),
			};
		},
		onSuccess: async (_, { draft }, context) => {
			toast.success(
				draft.paymentCreditCardId
					? "Transação associada à fatura."
					: draft.type === "YIELD"
						? "Rendimento registrado."
						: "Transação registrada.",
				{ id: context?.toastId, position: "bottom-right" },
			);
		},
	});

	return (
		<Dialog onOpenChange={handleOpenChange} open={open}>
			<DialogContent
				className="sm:max-w-lg"
				onInputCapture={event => {
					if (event.target instanceof HTMLInputElement && event.target.id === "transaction-amount")
						currencyExplicit.current = true;
				}}
			>
				<DialogHeader>
					<DialogTitle>Nova transação</DialogTitle>
					<DialogDescription>Informe os dados da movimentação.</DialogDescription>
				</DialogHeader>
				<DialogBody>
					<div>
						<div className="grid min-w-0 grid-cols-1 gap-4 px-1 py-1 pr-3">
							<TransactionDetailsFields
								amount={draft.amount}
								amountIsPoints={pointsConversion.amountIsPoints}
								bookingCurrency={draft.currency}
								counterpart={pointsConversion.counterpart}
								counterpartCurrency={
									pointsConversion.counterpart === "payment"
										? selectedStatement?.currency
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
														setDraft(current => ({
															...current,
															destinationNetworkId,
														})),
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
														setDraft(current => ({
															...current,
															destinationNetworkId,
														})),
													value: draft.destinationNetworkId,
												}
											: sides.originCrypto
												? {
														label:
															draft.type === "TRANSFER"
																? "Rede de origem"
																: "Rede",
														onChange: originNetworkId =>
															setDraft(current => ({
																...current,
																originNetworkId,
															})),
														value: draft.originNetworkId,
													}
												: undefined,
								}}
								currencyCode={
									draft.type === "YIELD"
										? (primaryCurrency(account) ?? draft.currency)
										: draft.currency
								}
								date={draft.date}
								description={description}
								destinationAmount={draft.destinationAmount}
								fees={draft.fees}
								includeYield
								isHidden={draft.isHidden}
								onAmountChange={amount => setDraft(current => ({ ...current, amount }))}
								onCounterpartChange={value =>
									setDraft(current =>
										pointsConversion.counterpart === "payment"
											? { ...current, paymentAmount: value }
											: { ...current, destinationAmount: value },
									)
								}
								onCurrencyChange={
									draft.type !== "YIELD"
										? currency => {
												currencyExplicit.current = true;
												setDraft(current => ({ ...current, currency }));
											}
										: undefined
								}
								onDateChange={date => setDraft(current => ({ ...current, date }))}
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
													current ? { ...current, destinationCurrency } : current,
												)
										: undefined
								}
								onFeesChange={
									draft.type !== "YIELD"
										? fees => setDraft(current => ({ ...current, fees }))
										: undefined
								}
								onIsHiddenChange={isHidden => setDraft(current => ({ ...current, isHidden }))}
								onPaymentAmountChange={value =>
									setDraft(current => ({ ...current, paymentAmount: value }))
								}
								onStoreNameChange={storeName =>
									setDraft(current => ({ ...current, storeName }))
								}
								onTagsChange={tags => setDraft(current => ({ ...current, tags }))}
								onTimeChange={time => setDraft(current => ({ ...current, time }))}
								onTypeChange={type => {
									if (type === "TRANSFER") setIsDebt(false);
									setDraft(current => ({
										...current,
										...getTransactionFormAccounts(current, type),
										paymentCreditCardId:
											type === "EXPENSE" ? current.paymentCreditCardId : "",
										type,
									}));
								}}
								paymentAmount={draft.paymentAmount}
								paymentCurrency={selectedStatement?.currency}
								showDescription={draft.type !== "YIELD"}
								showStore={draft.type === "EXPENSE"}
								showTags={draft.type !== "TRANSFER" && draft.type !== "YIELD"}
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
										setDraft(current => ({
											...current,
											paymentCreditCardId,
										}));
										setIsDebt(false);
									}}
									options={sameOwnerRows(
										writableRows(payableStatementsQuery.data ?? []),
										accountsQuery.data?.find(
											item =>
												item.id === (account?.id ?? draft.originFinancialAccountId),
										),
									).map(card => ({
										label: ownerLabel(getCreditCardDisplayName(card), card),
										value: card.id,
									}))}
									placeholder="Nenhum cartão selecionado"
									searchable
									value={draft.paymentCreditCardId}
								/>
							) : null}
							{draft.type === "EXPENSE" &&
							!draft.paymentCreditCardId &&
							!originIsCrypto &&
							!isCryptoAsset(draft.currency) &&
							payableLoans.length > 0 ? (
								<CustomSelect
									label="Pagamento de empréstimo"
									onValueChange={setLoanId}
									options={[
										{ label: "Não associar", special: true, value: "" },
										...payableLoans.map(loan => ({
											label: ownerLabel(loan.description?.trim() || loan.lender, loan),
											value: loan.id,
										})),
									]}
									placeholder="Ex: Consignado"
									searchable
									value={loanId}
								/>
							) : null}
							{draft.type !== "TRANSFER" && draft.type !== "YIELD" && !selectedStatement ? (
								<div className="grid gap-3 rounded-2xl border p-3">
									<CheckboxField
										checkboxProps={{
											checked: isDebt,
											disabled: isCryptoAsset(draft.currency),
											id: "transaction-is-debt",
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
											amount={Number(draft.amount)}
											currencyCode={draft.currency}
											onChange={setDebtSplit}
											ownerId={debtOwnerId}
											showParticipantDescriptions={draft.type === "EXPENSE"}
											value={debtSplit}
										/>
									) : null}
								</div>
							) : null}
							{(account === undefined || draft.type === "TRANSFER") &&
								(accountsQuery.isPending || primaryAccounts.length > 0) && (
									<CustomSelect
										disabled={accountsQuery.isPending || accountsQuery.isError}
										label={
											draft.type === "INCOME" || draft.type === "YIELD"
												? "Conta de destino"
												: draft.type === "TRANSFER"
													? "Conta de origem"
													: "Conta"
										}
										onValueChange={accountId =>
											setDraft(current =>
												current.type === "INCOME" || current.type === "YIELD"
													? {
															...current,
															destinationFinancialAccountId: accountId,
															originFinancialAccountId: "",
														}
													: {
															...current,
															destinationFinancialAccountId:
																current.type === "TRANSFER"
																	? account && accountId !== account.id
																		? account.id
																		: current.destinationFinancialAccountId ===
																					accountId &&
																			  !isCryptoAccount(
																					findAccount(accountId),
																			  )
																			? ""
																			: current.destinationFinancialAccountId
																	: "",
															originFinancialAccountId: accountId,
														},
											)
										}
										options={primaryAccounts.map(account => ({
											label: ownerLabel(
												getFinancialAccountOptionLabel(account),
												account,
											),
											value: account.id,
										}))}
										placeholder="Selecione a conta"
										required
										searchable
										value={primaryAccountId}
									/>
								)}
							{draft.type === "TRANSFER" &&
								account === undefined &&
								draft.originFinancialAccountId &&
								draft.destinationFinancialAccountId && (
									<SwapAccountsButton
										onSwap={() =>
											setDraft(current => ({
												...current,
												destinationFinancialAccountId:
													current.originFinancialAccountId,
												destinationNetworkId: current.originNetworkId,
												originFinancialAccountId:
													current.destinationFinancialAccountId,
												originNetworkId: current.destinationNetworkId,
											}))
										}
									/>
								)}
							{draft.type === "TRANSFER" &&
								(accountsQuery.isPending || transferDestinationAccounts.length > 0) && (
									<CustomSelect
										disabled={accountsQuery.isPending || accountsQuery.isError}
										label="Conta de destino"
										onValueChange={destinationFinancialAccountId =>
											setDraft(current => ({
												...current,
												destinationFinancialAccountId,
												originFinancialAccountId:
													account && destinationFinancialAccountId !== account.id
														? account.id
														: current.originFinancialAccountId,
											}))
										}
										options={transferDestinationAccounts
											.filter(
												account =>
													account.id !== draft.originFinancialAccountId ||
													isCryptoAccount(account),
											)
											.map(account => ({
												label: ownerLabel(
													getFinancialAccountOptionLabel(account),
													account,
												),
												value: account.id,
											}))}
										placeholder="Selecione o destino"
										required
										searchable
										value={draft.destinationFinancialAccountId}
									/>
								)}
							{sidesMessage && (originIsCrypto || sides.destinationCrypto) ? (
								<p className="text-muted-foreground text-xs" role="status">
									{sidesMessage}
								</p>
							) : null}
							{sharedTransferOwner ? (
								<p className="text-muted-foreground text-xs">
									{sharedTransferOwner} é outra pessoa: será registrada uma saída na conta
									de origem e uma entrada na conta de destino, cada uma no extrato do seu
									dono.
								</p>
							) : null}
						</div>
					</div>
					{draft.type !== "YIELD" && (
						<RecurrenceLinkField
							date={draft.date}
							disabled={create.isPending}
							onChange={setRecurrenceChange}
							target={{
								...(accountsQuery.data?.find(
									item =>
										item.id ===
										(account?.id ??
											(draft.type === "INCOME"
												? draft.destinationFinancialAccountId
												: draft.originFinancialAccountId)),
								) ?? {}),
								id: "",
								kind: "TRANSACTION",
							}}
							value={recurrenceChange}
						/>
					)}
				</DialogBody>
				<DialogFooter>
					<Button
						className="cursor-pointer"
						onClick={() => handleOpenChange(false)}
						variant="outline"
					>
						Descartar
					</Button>
					<Button
						className="cursor-pointer disabled:cursor-not-allowed"
						disabled={
							!validAssetAmount(draft.amount, draft.currency) ||
							(isCryptoAsset(draft.currency) &&
								!!draft.paymentCreditCardId &&
								!draft.paymentAmount) ||
							draft.fees.some(
								fee =>
									!fee.name.trim() || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(fee.amount)),
							) ||
							!primaryAccountId ||
							sidesMessage !== null ||
							(pointsConversion.counterpart !== null &&
								!/^[+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(counterpartValue)) ||
							(draft.type === "TRANSFER" &&
								draft.destinationCurrency !== "" &&
								draft.destinationCurrency !== draft.currency &&
								!validAssetAmount(
									draft.destinationAmount,
									draft.destinationCurrency || draft.currency,
								)) ||
							(isDebt && isCryptoAsset(draft.currency)) ||
							(isDebt &&
								!isCryptoAsset(draft.currency) &&
								!calculateDebtSplit(Number(draft.amount), debtSplit, draft.currency)) ||
							(draft.type === "TRANSFER" && !draft.destinationFinancialAccountId)
						}
						onClick={event => {
							const dialog = event.currentTarget.closest('[role="dialog"]');
							const raw = (id: string) =>
								dialog?.querySelector<HTMLInputElement>(`#${id}-raw`)?.value;
							create.mutate({
								debtSplit,
								description,
								draft: {
									...draft,
									amount: raw("transaction-amount") ?? draft.amount,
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
								},
								isDebt,
								loanId: loanId || undefined,
								recurrenceChange,
							});
						}}
					>
						Salvar
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
