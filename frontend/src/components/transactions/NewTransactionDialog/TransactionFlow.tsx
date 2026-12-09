import { useMutation, useQuery } from "@tanstack/react-query";
import { decimalToUnits } from "@zaimu/finance/asset-amount";
import { isCryptoAsset } from "@zaimu/finance/money";
import { useEffect, useMemo, useRef, useState } from "react";
import { LuArrowUpDown, LuCoins, LuEyeOff, LuHandCoins, LuTriangleAlert } from "react-icons/lu";
import { FinancialFeeFields } from "@/components/currency";
import { DebtSplitEditor } from "@/components/debts";
import { NetworkPicker } from "@/components/network-suggestions";
import { RecurrenceLinkField } from "@/components/recurrences";
import { isForeign, ownerKey, sameOwnerRows, useOwnerLabel, writableRows } from "@/components/sharing";
import { StorePicker } from "@/components/stores";
import { TagPicker } from "@/components/tags";
import { FormField } from "@/components/ui/FormField";
import { TimeField } from "@/components/ui/TimeField";
import { useIncomingShares } from "@/hooks/use-data-shares";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { primaryCurrency } from "@/lib/account-assets";
import type { DebtSplitInput, FinancialAccount, FinancialFee, Transaction } from "@/lib/api";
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
import { useAuthStore } from "@/stores/auth";
import { useCurrencyStore } from "@/stores/currency";
import { describeSides, isCryptoAccount, networkPayload, normalizeSides, sidesError } from "../crypto-sides";
import { TransactionConversionPreview } from "../TransactionConversionPreview";
import { formatAmount } from "./amount-format";
import { AmountBox } from "./AmountBox";
import { CurrencyMenu } from "./CurrencyMenu";
import { DateTile } from "./DateTile";
import { flowHint, FlowLayout, useFlowSteps } from "./FlowLayout";
import { FlowSummary } from "./FlowSummary";
import { OptionPicker, type PickerOption } from "./OptionPicker";
import { SwitchTrack, ToggleTile } from "./ToggleTile";
import { type TransactionKind, transactionKindInfo } from "./transaction-kinds";
import { useAccountOptions } from "./use-account-options";

export type CashKind = Exclude<TransactionKind, "CARD">;

function validAssetAmount(value: string, code: string) {
	try {
		return decimalToUnits(value, code) > 0n;
	} catch {
		return false;
	}
}

const validNumber = (value: string | number) => /^[+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(value));

const initialDraft = (kind: CashKind, account?: FinancialAccount) => {
	const savingsDestination = account?.type === "SAVINGS" && kind === "TRANSFER";
	const destinationOnly = kind === "INCOME" || kind === "YIELD";
	return {
		amount: "",
		currency:
			account?.assets?.length === 1
				? account.assets[0]!.assetCode
				: (primaryCurrency(account) ?? activeCurrency()),
		date: getLocalDateKey(),
		destinationAmount: "",
		destinationCurrency: "",
		destinationFinancialAccountId: savingsDestination || (destinationOnly && account) ? account!.id : "",
		destinationNetworkId: "",
		fees: [] as FinancialFee[],
		isHidden: false,
		originFinancialAccountId: account && !savingsDestination && !destinationOnly ? account.id : "",
		originNetworkId: "",
		paymentAmount: "",
		paymentCreditCardId: "",
		storeName: "",
		tags: [] as string[],
		time: getCurrentLocalTime(),
		type: kind,
	};
};

type Draft = ReturnType<typeof initialDraft>;

interface CreateInput {
	debtSplit: DebtSplitInput;
	description: string;
	draft: Draft;
	isDebt: boolean;
	loanId?: string;
	recurrenceChange: RecurrenceLinkChange;
}

/** Steps, validation and saving of an expense, income, transfer or yield. */
export function TransactionFlow({
	account,
	kind,
	onDiscard,
	onSaved,
}: {
	/** Account the dialog was opened from: preselected and locked where it applies. */
	account?: FinancialAccount;
	kind: CashKind;
	onDiscard: () => void;
	onSaved: (title: string, summary: string) => void;
}) {
	const identity = useCacheIdentity();
	const flow = useFlowSteps();
	const info = transactionKindInfo(kind);
	const [rawDraft, setDraft] = useState(() => initialDraft(kind, account));
	const currencyExplicit = useRef(false);
	const effectiveCurrency = useCurrencyStore(state => state.currency);
	const [tried, setTried] = useState(false);
	const [feesOn, setFeesOn] = useState(false);
	const [isDebt, setIsDebt] = useState(false);
	const [loanId, setLoanId] = useState("");
	const [debtSplit, setDebtSplit] = useState<DebtSplitInput>({
		mode: "SHARES",
		ownerShares: null,
		participants: [{ debtPersonId: "", shares: 1 }],
	});
	const [description, setDescription] = useDebouncedInput("", () => undefined);
	const [recurrenceChange, setRecurrenceChange] = useState<RecurrenceLinkChange>(undefined);
	const ownerLabel = useOwnerLabel();
	const options = useAccountOptions();
	const incomingShares = useIncomingShares();
	const accountsQuery = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const primaryInitialized = useRef(false);
	useEffect(() => {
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
	}, [accountsQuery.data, account]);
	const findAccount = (id: string) =>
		accountsQuery.data?.find(item => item.id === id) ?? (account?.id === id ? account : undefined);
	const originAccountId = account && kind !== "TRANSFER" ? account.id : rawDraft.originFinancialAccountId;
	const destinationAccountId =
		account && kind !== "TRANSFER" ? account.id : rawDraft.destinationFinancialAccountId;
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
	const cardsQuery = useQuery({
		enabled: identity !== null && kind === "EXPENSE",
		queryFn: () => dataService.creditCards.getAll(),
		queryKey: queryKeys.creditCards.list(identity!),
	});
	const writableAccounts = writableRows(accountsQuery.data ?? []);
	const balanceDestinationAccounts = writableAccounts
		.filter(item => item.type !== "CREDIT_CARD" && item.type !== "REWARDS")
		.filter(item => !isCryptoAccount(item))
		.toSorted(compareFinancialAccountsByOptionLabel);
	const transferOriginAccount = writableAccounts.find(
		item => item.id === (account?.id ?? draft.originFinancialAccountId),
	);
	// Transfers may target accounts other people shared with the user; those become an expense plus an income.
	const transferDestinationAccounts = writableAccounts
		.filter(item => item.type !== "CREDIT_CARD")
		.toSorted(compareFinancialAccountsByOptionLabel);
	const incomeDestinationAccounts = writableAccounts
		.filter(item => item.type !== "CREDIT_CARD")
		.toSorted(compareFinancialAccountsByOptionLabel);
	// Card payments are fiat-only; a crypto account may be both sides of a bridge.
	const sourceAccounts = getTransactionSourceAccounts(writableAccounts)
		.filter(item => !draft.paymentCreditCardId || !isCryptoAccount(item))
		.filter(
			item =>
				kind !== "TRANSFER" ||
				item.id !== draft.destinationFinancialAccountId ||
				isCryptoAccount(item),
		)
		.toSorted(compareFinancialAccountsByOptionLabel);
	const transferDestination = writableAccounts.find(
		item => item.id === draft.destinationFinancialAccountId,
	);
	const sharedTransferOwner =
		kind === "TRANSFER" &&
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
		kind === "INCOME"
			? incomeDestinationAccounts
			: kind === "YIELD"
				? balanceDestinationAccounts
				: sourceAccounts;
	const selectedStatement = cardsQuery.data?.find(item => item.id === draft.paymentCreditCardId);
	const primaryAccountId =
		kind === "INCOME" || kind === "YIELD"
			? (account?.id ?? draft.destinationFinancialAccountId)
			: kind === "TRANSFER"
				? draft.originFinancialAccountId
				: (account?.id ?? draft.originFinancialAccountId);
	const pointsConversion = getPointsConversion({
		destination: accountsQuery.data?.find(item => item.id === draft.destinationFinancialAccountId),
		hasCard: Boolean(draft.paymentCreditCardId),
		origin: accountsQuery.data?.find(item => item.id === (account?.id ?? draft.originFinancialAccountId)),
		type: kind,
	});
	const counterpartValue =
		pointsConversion.counterpart === "payment" ? draft.paymentAmount : draft.destinationAmount;
	useEffect(() => {
		const currency =
			(account?.assets?.length === 1 ? account.assets[0]!.assetCode : primaryCurrency(account)) ??
			(() => {
				const selected = accountsQuery.data?.find(item => item.id === primaryAccountId);
				return selected?.assets?.length === 1
					? selected.assets[0]!.assetCode
					: primaryCurrency(selected);
			})() ??
			effectiveCurrency;
		setDraft(current =>
			current.amount || currencyExplicit.current || current.currency === currency
				? current
				: { ...current, currency },
		);
	}, [account, accountsQuery.data, primaryAccountId, effectiveCurrency]);
	const loansQuery = useQuery({
		enabled: identity !== null && kind === "EXPENSE" && !useAuthStore.getState().isGuestMode,
		queryFn: () => dataService.loans.getAll(),
		queryKey: queryKeys.loans.list(identity!),
	});
	// The receipt is written on the loan, so only offer loans the user can edit, owned by the expense's owner.
	const payableLoans = sameOwnerRows(
		writableRows(loansQuery.data ?? []).filter(loan => (loan.remainingInstallments ?? 0) > 0),
		accountsQuery.data?.find(item => item.id === (account?.id ?? draft.originFinancialAccountId)),
	);
	const payableCards = sameOwnerRows(
		writableRows(cardsQuery.data ?? []),
		accountsQuery.data?.find(item => item.id === (account?.id ?? draft.originFinancialAccountId)),
	);

	const amountCurrency = kind === "YIELD" ? (primaryCurrency(account) ?? draft.currency) : draft.currency;
	const destinationCurrency = draft.destinationCurrency || draft.currency;
	const needsReceived =
		kind === "TRANSFER" && !pointsConversion.counterpart && destinationCurrency !== draft.currency;
	const showDebt = kind !== "TRANSFER" && kind !== "YIELD";
	const debtBlocked = isCryptoAsset(draft.currency) || Boolean(selectedStatement);
	const debtOn = isDebt && showDebt && !debtBlocked;
	const showFees = kind !== "YIELD" && sides.feeAssetKind !== null;
	const feeList = showFees ? draft.fees : [];
	const accountLabel = (id: string) => {
		const item = findAccount(id);
		return item ? ownerLabel(getFinancialAccountOptionLabel(item), item) : "";
	};

	const requirements: [string, boolean][] = [
		...(kind === "TRANSFER"
			? ([
					["origem", Boolean(primaryAccountId)],
					["destino", Boolean(draft.destinationFinancialAccountId)],
				] as [string, boolean][])
			: ([["conta", Boolean(primaryAccountId)]] as [string, boolean][])),
		[
			pointsConversion.amountIsPoints ? "pontos" : "valor",
			validAssetAmount(draft.amount, draft.currency),
		],
		...(needsReceived
			? ([["valor recebido", validAssetAmount(draft.destinationAmount, destinationCurrency)]] as [
					string,
					boolean,
				][])
			: []),
		...(pointsConversion.counterpart
			? ([
					[
						pointsConversion.counterpart === "payment"
							? "valor creditado na fatura"
							: pointsConversion.counterpartIsPoints
								? "pontos recebidos"
								: "valor recebido",
						validNumber(counterpartValue),
					],
				] as [string, boolean][])
			: []),
		...(isCryptoAsset(draft.currency) && draft.paymentCreditCardId
			? ([["valor creditado na fatura", Boolean(draft.paymentAmount)]] as [string, boolean][])
			: []),
		...(feeList.length
			? ([
					[
						"taxas",
						feeList.every(
							fee => fee.name.trim() && validNumber(fee.amount) && Number(fee.amount) > 0,
						),
					],
				] as [string, boolean][])
			: []),
		...(debtOn
			? ([["rateio", Boolean(calculateDebtSplit(Number(draft.amount), debtSplit, draft.currency))]] as [
					string,
					boolean,
				][])
			: []),
		...(sidesMessage ? ([["ativos compatíveis", false]] as [string, boolean][]) : []),
	];
	const missing = requirements.filter(([, ok]) => !ok).map(([name]) => name);
	// The fee and debt checks belong to the "Extras" step, so they do not keep the first step open.
	const EXTRA_REQUIREMENTS = new Set(["rateio", "taxas"]);
	const canSave = missing.length === 0;
	const baseReady = requirements.slice(0, kind === "TRANSFER" ? 3 : 2).every(([, ok]) => ok);
	const amountText = draft.amount
		? formatAmount(draft.amount, amountCurrency, pointsConversion.amountIsPoints)
		: "";
	const summary = !baseReady
		? "Obrigatórios ainda não preenchidos"
		: kind === "TRANSFER"
			? `${accountLabel(primaryAccountId)} → ${accountLabel(draft.destinationFinancialAccountId)} · ${amountText}`
			: `${accountLabel(primaryAccountId)} · ${amountText}`;
	const steps = [
		{ done: missing.every(name => EXTRA_REQUIREMENTS.has(name)), label: info.stepLabel, required: true },
		{
			done: Boolean(description.trim() || draft.storeName || draft.tags.length || draft.isHidden),
			label: "Detalhes",
			required: false,
		},
		...(kind === "YIELD"
			? []
			: [
					{
						done: Boolean(feeList.length || debtOn || draft.paymentCreditCardId || loanId),
						label: "Extras",
						required: false,
					},
				]),
	];

	const create = useMutation({
		meta: { cacheOperations: ["yield", "transaction", "recurring"] },
		mutationFn: async ({
			debtSplit,
			description,
			draft,
			isDebt,
			loanId,
			recurrenceChange,
		}: CreateInput) => {
			const finish = async (transaction: Transaction) => {
				await applyRecurrenceLink({
					change: recurrenceChange,
					kind: "TRANSACTION",
					recordId: transaction.id,
				});
				return transaction;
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
		onError: (error, variables) => {
			toast.error(error.message, {
				action: { label: "Tentar novamente", onClick: () => create.mutate(variables) },
			});
		},
		onSuccess: (_, { draft }) => {
			onSaved(
				draft.paymentCreditCardId
					? "Transação associada à fatura"
					: draft.type === "YIELD"
						? "Rendimento registrado"
						: "Transação registrada",
				summary,
			);
		},
	});

	const submit = () => {
		if (create.isPending) return;
		if (!canSave) {
			setTried(true);
			if (!baseReady) flow.go(1);
			return;
		}
		create.mutate({
			debtSplit,
			description,
			draft: { ...draft, fees: feeList },
			isDebt: debtOn,
			loanId: loanId || undefined,
			recurrenceChange,
		});
	};
	const required = (ok: boolean) => (tried && !ok ? "Obrigatório" : null);
	const lockedReason = (id: string) =>
		account && id === account.id ? "Aberto a partir desta conta" : undefined;
	const accountOptions = (items: FinancialAccount[]) => items.map(options.account);
	const setAmount = (amount: string) => {
		currencyExplicit.current = true;
		setDraft(current => ({ ...current, amount }));
	};
	const onPrimaryAccount = (accountId: string) =>
		setDraft(current =>
			current.type === "INCOME" || current.type === "YIELD"
				? { ...current, destinationFinancialAccountId: accountId, originFinancialAccountId: "" }
				: {
						...current,
						destinationFinancialAccountId:
							current.type === "TRANSFER"
								? account && accountId !== account.id
									? account.id
									: current.destinationFinancialAccountId === accountId &&
										  !isCryptoAccount(findAccount(accountId))
										? ""
										: current.destinationFinancialAccountId
								: "",
						originFinancialAccountId: accountId,
					},
		);
	const networkPickers = (
		<>
			{kind === "INCOME" && sides.destinationCrypto ? (
				<NetworkPicker
					label="Rede"
					onChange={networkId =>
						setDraft(current => ({ ...current, destinationNetworkId: networkId ?? "" }))
					}
					value={draft.destinationNetworkId || null}
				/>
			) : sides.originCrypto ? (
				<NetworkPicker
					label={kind === "TRANSFER" ? "Rede de origem" : "Rede"}
					onChange={networkId =>
						setDraft(current => ({ ...current, originNetworkId: networkId ?? "" }))
					}
					value={draft.originNetworkId || null}
				/>
			) : null}
			{kind === "TRANSFER" && sides.destinationCrypto ? (
				<NetworkPicker
					label="Rede de destino"
					onChange={networkId =>
						setDraft(current => ({ ...current, destinationNetworkId: networkId ?? "" }))
					}
					value={draft.destinationNetworkId || null}
				/>
			) : null}
		</>
	);

	const stepOne = (
		<>
			{kind === "TRANSFER" ? (
				<div className="flex flex-col">
					<OptionPicker
						error={required(Boolean(primaryAccountId))}
						id="transaction-origin"
						label="Conta de origem"
						loadError={accountsQuery.isError}
						loading={accountsQuery.isPending}
						onRetry={() => void accountsQuery.refetch()}
						onValueChange={onPrimaryAccount}
						options={accountOptions(sourceAccounts)}
						placeholder="Selecione a origem"
						required
						searchable
						value={primaryAccountId}
					/>
					{draft.originFinancialAccountId && draft.destinationFinancialAccountId && !account ? (
						<div className="relative z-[2] -mb-4 flex justify-center">
							<SwapButton
								onSwap={() =>
									setDraft(current => ({
										...current,
										destinationFinancialAccountId: current.originFinancialAccountId,
										originFinancialAccountId: current.destinationFinancialAccountId,
									}))
								}
							/>
						</div>
					) : (
						<div className="h-3" />
					)}
					<OptionPicker
						error={required(Boolean(draft.destinationFinancialAccountId))}
						id="transaction-destination"
						label="Conta de destino"
						loadError={accountsQuery.isError}
						loading={accountsQuery.isPending}
						onRetry={() => void accountsQuery.refetch()}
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
						options={accountOptions(
							transferDestinationAccounts.filter(
								item => item.id !== draft.originFinancialAccountId || isCryptoAccount(item),
							),
						)}
						placeholder="Selecione o destino"
						required
						searchable
						value={draft.destinationFinancialAccountId}
					/>
				</div>
			) : (
				<OptionPicker
					error={required(Boolean(primaryAccountId))}
					id="transaction-account"
					label={kind === "EXPENSE" ? "Conta" : "Conta de destino"}
					loadError={accountsQuery.isError}
					loading={accountsQuery.isPending && !account}
					locked={lockedReason(primaryAccountId)}
					onRetry={() => void accountsQuery.refetch()}
					onValueChange={onPrimaryAccount}
					options={accountOptions(
						account && !primaryAccounts.some(item => item.id === account.id)
							? [account, ...primaryAccounts]
							: primaryAccounts,
					)}
					placeholder="Selecione a conta"
					required
					searchable
					value={primaryAccountId}
				/>
			)}
			{networkPickers}
			<AmountBox
				assetCode={amountCurrency}
				currency={
					kind !== "YIELD" && !pointsConversion.amountIsPoints ? (
						<CurrencyMenu
							allowCrypto
							assetKind={sides.assetKind}
							label="Ativo da transação"
							onValueChange={currency => {
								currencyExplicit.current = true;
								setDraft(current => ({ ...current, currency }));
							}}
							value={draft.currency}
						/>
					) : undefined
				}
				error={required(validAssetAmount(draft.amount, draft.currency)) && "Informe o valor"}
				id="transaction-amount"
				label={
					pointsConversion.amountIsPoints
						? "Pontos gastos"
						: kind === "TRANSFER"
							? "Valor enviado"
							: kind === "YIELD"
								? "Valor do rendimento"
								: "Valor"
				}
				onValueChange={setAmount}
				points={pointsConversion.amountIsPoints}
				value={draft.amount}
			/>
			{kind === "TRANSFER" && !pointsConversion.counterpartIsPoints ? (
				<div className="flex flex-col gap-2.5">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<span className="text-[13px] font-semibold text-[#c4c4d2]">Ativo de destino</span>
						<CurrencyMenu
							allowCrypto
							assetKind={sides.destinationAssetKind}
							label="Ativo de destino"
							onValueChange={currency =>
								setDraft(current => ({
									...current,
									destinationAmount: "",
									destinationCurrency: currency === current.currency ? "" : currency,
								}))
							}
							value={destinationCurrency}
						/>
					</div>
					{needsReceived ? (
						<AmountBox
							assetCode={destinationCurrency}
							error={required(validAssetAmount(draft.destinationAmount, destinationCurrency))}
							footer={
								!isCryptoAsset(draft.currency) && !isCryptoAsset(destinationCurrency) ? (
									<TransactionConversionPreview
										amount={draft.amount}
										bookingCurrency={draft.currency}
										date={draft.date}
										fees={feeList}
										onUse={destinationAmount =>
											setDraft(current => ({ ...current, destinationAmount }))
										}
										sourceCurrency={draft.currency}
										targetCurrency={destinationCurrency}
									/>
								) : undefined
							}
							id="transaction-destination-amount"
							label="Valor recebido"
							onValueChange={destinationAmount =>
								setDraft(current => ({ ...current, destinationAmount }))
							}
							size="md"
							value={draft.destinationAmount}
						/>
					) : null}
				</div>
			) : null}
			{pointsConversion.counterpart === "destination" ? (
				<AmountBox
					assetCode={destinationCurrency}
					error={required(validNumber(counterpartValue))}
					id="transaction-counterpart-amount"
					label={pointsConversion.counterpartIsPoints ? "Pontos recebidos" : "Valor recebido"}
					onValueChange={destinationAmount =>
						setDraft(current => ({ ...current, destinationAmount }))
					}
					points={pointsConversion.counterpartIsPoints}
					size="md"
					value={draft.destinationAmount}
				/>
			) : null}
			{sidesMessage && (originIsCrypto || sides.destinationCrypto) ? (
				<p
					className="m-0 flex items-start gap-2 rounded-xl border border-[rgba(251,191,36,.25)] bg-[rgba(251,191,36,.08)] px-3 py-2.5 text-xs leading-[1.45] text-[#fcd877]"
					role="status"
				>
					<LuTriangleAlert aria-hidden="true" className="mt-px size-3.5 shrink-0" />
					{sidesMessage}
				</p>
			) : null}
			{sharedTransferOwner ? (
				<p className="m-0 text-xs text-[#a3a3b4]">
					{sharedTransferOwner} é outra pessoa: será registrada uma saída na conta de origem e uma
					entrada na conta de destino, cada uma no extrato do seu dono.
				</p>
			) : null}
			<DateTile
				id="transaction-date"
				label="Data"
				onValueChange={date => setDraft(current => ({ ...current, date }))}
				value={draft.date}
			/>
			{kind !== "YIELD" ? (
				<RecurrenceLinkField
					date={draft.date}
					disabled={create.isPending}
					onChange={setRecurrenceChange}
					target={{ ...(findAccount(primaryAccountId) ?? {}), id: "", kind: "TRANSACTION" }}
					value={recurrenceChange}
				/>
			) : null}
		</>
	);

	const stepTwo = (
		<>
			<FlowSummary ready={baseReady} text={summary} />
			{kind !== "YIELD" ? (
				<FormField
					autoComplete="off"
					id="transaction-description"
					label="Descrição"
					name="description"
					onChange={event => setDescription(event.currentTarget.value)}
					placeholder="Ex: Mercado do mês"
					type="text"
					value={description}
				/>
			) : null}
			<div
				className={`grid min-w-0 gap-2.5 ${kind === "EXPENSE" ? "sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]" : ""}`}
			>
				{kind === "EXPENSE" ? (
					<StorePicker
						onValueChange={storeName => setDraft(current => ({ ...current, storeName }))}
						value={draft.storeName}
					/>
				) : null}
				<TimeField
					id="transaction-time"
					label="Horário"
					name="time"
					onValueChange={time => setDraft(current => ({ ...current, time }))}
					placeholder="14:30"
					value={draft.time}
				/>
			</div>
			{kind !== "TRANSFER" && kind !== "YIELD" ? (
				<TagPicker
					onValueChange={tags => setDraft(current => ({ ...current, tags }))}
					value={draft.tags}
				/>
			) : null}
			<button
				aria-checked={draft.isHidden}
				className="flex w-full cursor-pointer items-center gap-2.5 px-0.5 py-1 text-left"
				onClick={() => setDraft(current => ({ ...current, isHidden: !current.isHidden }))}
				role="switch"
				type="button"
			>
				<LuEyeOff
					aria-hidden="true"
					className="size-4 shrink-0"
					style={{ color: draft.isHidden ? "#a78bfa" : "#8b8b9e", transition: "color .25s" }}
				/>
				<span className="flex-1 text-[13px] font-semibold text-[#c4c4d2]">
					Ocultar na lista do dia
				</span>
				<SwitchTrack checked={draft.isHidden} />
			</button>
		</>
	);

	const cardOptions: PickerOption[] = [
		{
			avatar: { initial: "-" },
			description: "Não associar",
			label: "Nenhum cartão",
			special: true,
			value: "",
		},
		...payableCards.map(card =>
			options.card(
				card,
				accountsQuery.data?.find(item => item.id === card.financialAccountId),
			),
		),
	];
	const stepThree = (
		<>
			<FlowSummary ready={baseReady} text={summary} />
			{kind === "EXPENSE" && !originIsCrypto ? (
				<OptionPicker
					id="transaction-payment-card"
					label="Cartão para pagar"
					loadError={cardsQuery.isError}
					loading={cardsQuery.isPending}
					onRetry={() => void cardsQuery.refetch()}
					onValueChange={paymentCreditCardId => {
						setDraft(current => ({ ...current, paymentCreditCardId }));
						setIsDebt(false);
						if (paymentCreditCardId) setLoanId("");
					}}
					options={cardOptions}
					placeholder="Nenhum cartão"
					searchable
					value={draft.paymentCreditCardId}
				/>
			) : null}
			{pointsConversion.counterpart === "payment" ? (
				<AmountBox
					assetCode={selectedStatement?.currency ?? draft.currency}
					error={required(validNumber(counterpartValue))}
					id="transaction-counterpart-amount"
					label="Valor creditado na fatura"
					onValueChange={paymentAmount => setDraft(current => ({ ...current, paymentAmount }))}
					size="md"
					value={draft.paymentAmount}
				/>
			) : selectedStatement?.currency &&
			  (draft.currency !== selectedStatement.currency ||
					(primaryCurrency(originAccount) ?? draft.currency) !== selectedStatement.currency) ? (
				<AmountBox
					assetCode={selectedStatement.currency}
					error={isCryptoAsset(draft.currency) ? required(Boolean(draft.paymentAmount)) : null}
					footer={
						<>
							<span className="text-xs text-[#8b8b9e]">
								Informe valor efetivo ou deixe conversão automática.
							</span>
							{!isCryptoAsset(draft.currency) ? (
								<TransactionConversionPreview
									amount={draft.amount}
									bookingCurrency={primaryCurrency(originAccount) ?? draft.currency}
									date={draft.date}
									fees={feeList}
									onUse={paymentAmount =>
										setDraft(current => ({ ...current, paymentAmount }))
									}
									sourceCurrency={draft.currency}
									targetCurrency={selectedStatement.currency}
								/>
							) : null}
						</>
					}
					id="transaction-payment-amount"
					label="Valor creditado na fatura"
					onValueChange={paymentAmount => setDraft(current => ({ ...current, paymentAmount }))}
					required={isCryptoAsset(draft.currency)}
					size="md"
					value={draft.paymentAmount}
				/>
			) : null}
			{kind === "EXPENSE" &&
			!draft.paymentCreditCardId &&
			!originIsCrypto &&
			!isCryptoAsset(draft.currency) &&
			payableLoans.length > 0 ? (
				<OptionPicker
					id="transaction-loan"
					label="Pagamento de empréstimo"
					onValueChange={setLoanId}
					options={[
						{
							avatar: { initial: "-" },
							description: "Não associar",
							label: "Não associar",
							special: true,
							value: "",
						},
						...payableLoans.map(loan => ({
							avatar: {
								color: "#fb923c",
								initial: (loan.lender || "E").charAt(0).toUpperCase(),
							},
							description: [loan.lender, `${loan.remainingInstallments} parcelas restantes`]
								.filter(Boolean)
								.join(" · "),
							label: ownerLabel(loan.description?.trim() || loan.lender, loan),
							value: loan.id,
						})),
					]}
					placeholder="Não associar"
					searchable
					value={loanId}
				/>
			) : null}
			<div className="flex flex-col gap-2">
				{showFees ? (
					<>
						<ToggleTile
							checked={feesOn || feeList.length > 0}
							color="#60a5fa"
							description={
								feeList.length
									? `${feeList.length} ${feeList.length > 1 ? "taxas" : "taxa"}`
									: "Tarifa, IOF ou outras"
							}
							icon={LuCoins}
							label="Taxas"
							onCheckedChange={checked => {
								setFeesOn(checked);
								setDraft(current => ({
									...current,
									fees: !checked
										? []
										: current.fees.length
											? current.fees
											: [
													sides.feeAssetKind === "crypto"
														? {
																amount: 0,
																assetCode: current.currency,
																name: "Taxa de rede",
																networkId:
																	current.originNetworkId || undefined,
																type: "FIXED",
															}
														: { amount: 0, name: "IOF", type: "FIXED" },
												],
								}));
							}}
						/>
						{feesOn || feeList.length > 0 ? (
							<div
								className="rounded-2xl border border-white/7 bg-white/2 p-3"
								style={{ animation: "zcFade .3s ease" }}
							>
								<FinancialFeeFields
									assetKind={sides.feeAssetKind ?? undefined}
									baseAmount={draft.amount || "0"}
									currencyCode={draft.currency}
									defaultNetworkId={draft.originNetworkId || undefined}
									fees={draft.fees}
									onChange={fees => setDraft(current => ({ ...current, fees }))}
									selectableAsset
								/>
							</div>
						) : null}
					</>
				) : null}
				{showDebt ? (
					<>
						<ToggleTile
							checked={debtOn}
							color="#ff6b81"
							description={
								selectedStatement
									? "Indisponível ao pagar uma fatura"
									: debtBlocked
										? "Rateios de dívidas exigem moeda fiduciária"
										: "Dividida ou paga por outra pessoa"
							}
							disabled={debtBlocked}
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
									amount={Number(draft.amount)}
									currencyCode={draft.currency}
									onChange={setDebtSplit}
									ownerId={debtOwnerId}
									showParticipantDescriptions={kind === "EXPENSE"}
									value={debtSplit}
								/>
							</div>
						) : null}
					</>
				) : null}
			</div>
		</>
	);

	return (
		<FlowLayout
			canSave={canSave}
			flow={flow}
			hint={flowHint(missing, flow.step, steps.length)}
			onDiscard={onDiscard}
			onSubmit={submit}
			pending={create.isPending}
			saveLabel="Salvar"
			steps={steps}
		>
			{flow.step === 1 ? stepOne : flow.step === 2 ? stepTwo : stepThree}
		</FlowLayout>
	);
}

function SwapButton({ onSwap }: { onSwap: () => void }) {
	const [turns, setTurns] = useState(0);
	return (
		<button
			aria-label="Inverter contas"
			className="flex size-[34px] cursor-pointer items-center justify-center rounded-full border border-white/14 bg-[#1c1c24] text-[#c4c4d2] hover:bg-white/10"
			onClick={() => {
				setTurns(current => current + 1);
				onSwap();
			}}
			style={{
				transform: `rotate(${turns * 180}deg)`,
				transition: "transform .45s cubic-bezier(.34,1.4,.64,1), background .2s",
			}}
			type="button"
		>
			<LuArrowUpDown aria-hidden="true" className="size-4" />
		</button>
	);
}
