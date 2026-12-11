import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { DebtSplitEditor } from "@/components/debts";
import { ImportDialog, ImportDialogContent } from "@/components/imports";
import { useAccountOptionLabel, useOwnerLabel } from "@/components/sharing";
import { TransactionDetailsFields } from "@/components/transactions/TransactionDetailsFields";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import {
	DialogBody,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { primaryCurrency } from "@/lib/account-assets";
import type { DebtSplitInput, FinancialAccount, TransactionImportItem } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { dataService } from "@/lib/dataService";
import { formatLocalTime } from "@/lib/date";
import { calculateDebtSplit, debtSplitToInput } from "@/lib/debt-split";
import { compareFinancialAccountsByOptionLabel, getTransactionSourceAccounts } from "@/lib/financial-account";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { getTransactionFormAccounts } from "@/lib/transaction-form-accounts";

type EditableItem = Omit<
	Pick<
		TransactionImportItem,
		| "amount"
		| "paymentCreditCardId"
		| "date"
		| "debtSplit"
		| "description"
		| "destinationAmount"
		| "destinationFinancialAccountId"
		| "fees"
		| "isHidden"
		| "originFinancialAccountId"
		| "storeName"
		| "tags"
		| "time"
		| "type"
	>,
	"debtSplit"
> & { debtSplit: DebtSplitInput | null };

const toDraft = (item: TransactionImportItem): EditableItem => ({
	amount: item.amount,
	date: item.date.slice(0, 10),
	debtSplit: debtSplitToInput(item.debtSplit),
	description: item.description ?? "",
	destinationAmount: item.destinationAmount ?? null,
	destinationFinancialAccountId: item.destinationFinancialAccountId ?? null,
	fees: item.fees ?? [],
	isHidden: item.isHidden,
	originFinancialAccountId: item.originFinancialAccountId ?? null,
	paymentCreditCardId: item.paymentCreditCardId ?? null,
	storeName: item.storeName ?? "",
	tags: item.tags,
	time: formatLocalTime(item.time) ?? "",
	type: item.type,
});

export function EditImportedTransactionDialog({
	accounts,
	initialData,
	item,
	onOpenChange,
	onSubmit,
	open,
	pending,
}: {
	accounts: FinancialAccount[];
	initialData?: Parameters<typeof dataService.transactionImports.updateItem>[2];
	item: TransactionImportItem | null;
	onOpenChange: (open: boolean) => void;
	onSubmit: (data: EditableItem) => Promise<void>;
	open: boolean;
	pending: boolean;
}) {
	const accountLabel = useAccountOptionLabel();
	const ownerLabel = useOwnerLabel();
	const identity = useCacheIdentity();
	const [draft, setDraft] = useState<EditableItem | null>(() => (item ? toDraft(item) : null));
	const [isDebt, setIsDebt] = useState(Boolean(item?.debtSplit));
	const [debtSplit, setDebtSplit] = useState<DebtSplitInput>(() => debtSplitToInput(item?.debtSplit));
	const [description, setDescription] = useDebouncedInput(item?.description ?? "", () => undefined);
	const payableStatementsQuery = useQuery({
		enabled: identity !== null && open && draft?.type === "EXPENSE",
		queryFn: () => dataService.creditCards.getAll(),
		queryKey: queryKeys.creditCards.list(identity!),
	});
	useEffect(() => {
		if (!item || !open) return;
		setDraft(initialData ? ({ ...toDraft(item), ...initialData } as EditableItem) : toDraft(item));
		setIsDebt(Boolean(initialData ? initialData.debtSplit : item.debtSplit));
		setDebtSplit(initialData?.debtSplit ?? debtSplitToInput(item.debtSplit));
		setDescription(initialData?.description ?? item.description ?? "");
	}, [initialData, item, open, setDescription]);
	if (!item || !draft) return null;
	const paymentCardOptions = (payableStatementsQuery.data ?? []).map(card => ({
		label: ownerLabel(getCreditCardDisplayName(card), card),
		value: card.id,
	}));
	if (
		draft.paymentCreditCardId &&
		!paymentCardOptions.some(option => option.value === draft.paymentCreditCardId)
	) {
		paymentCardOptions.unshift({ label: "Cartão atual", value: draft.paymentCreditCardId });
	}
	const balanceDestinationAccounts = accounts
		.filter(account => account.type !== "CREDIT_CARD" && account.type !== "REWARDS")
		.toSorted(compareFinancialAccountsByOptionLabel);
	const incomeDestinationAccounts = accounts
		.filter(account => account.type !== "CREDIT_CARD")
		.toSorted(compareFinancialAccountsByOptionLabel);
	const sourceAccounts = getTransactionSourceAccounts(accounts)
		.filter(account => draft.type !== "TRANSFER" || account.id !== draft.destinationFinancialAccountId)
		.toSorted(compareFinancialAccountsByOptionLabel);
	const primaryAccounts =
		draft.type === "INCOME"
			? incomeDestinationAccounts
			: draft.type === "YIELD"
				? balanceDestinationAccounts
				: sourceAccounts;
	const primaryAccountId =
		draft.type === "INCOME" || draft.type === "YIELD"
			? draft.destinationFinancialAccountId
			: draft.originFinancialAccountId;

	const currencyCode = primaryCurrency(accounts.find(account => account.id === primaryAccountId)) ?? "BRL";
	const destinationCurrency =
		primaryCurrency(accounts.find(account => account.id === draft.destinationFinancialAccountId)) ??
		currencyCode;
	const isCrossCurrencyTransfer =
		draft.type === "TRANSFER" &&
		Boolean(draft.destinationFinancialAccountId) &&
		destinationCurrency !== currencyCode;
	const fees = draft.fees ?? [];
	return (
		<ImportDialog onOpenChange={onOpenChange} open={open}>
			<ImportDialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Editar transação importada</DialogTitle>
					<DialogDescription>
						{item.requiresPaymentCard
							? "Pagamento de fatura: selecione o cartão antes de aprovar."
							: "Altere antes de aprovar as transações do extrato."}
					</DialogDescription>
				</DialogHeader>
				<DialogBody>
					<div>
						<div className="grid gap-4 pr-1">
							<TransactionDetailsFields
								amount={String(draft.amount)}
								counterpartCurrency={destinationCurrency}
								currencyCode={currencyCode}
								date={draft.date}
								description={description}
								destinationAmount={
									draft.destinationAmount ? String(draft.destinationAmount) : ""
								}
								fees={fees}
								feesIncludedInAmount
								includeYield
								isHidden={draft.isHidden}
								onAmountChange={amount =>
									setDraft(current =>
										current ? { ...current, amount: Number(amount) } : current,
									)
								}
								onDateChange={date =>
									setDraft(current => (current ? { ...current, date } : current))
								}
								onDescriptionChange={setDescription}
								onDestinationAmountChange={
									isCrossCurrencyTransfer
										? destinationAmount =>
												setDraft(current =>
													current
														? {
																...current,
																destinationAmount:
																	Number(destinationAmount) || null,
															}
														: current,
												)
										: undefined
								}
								onFeesChange={
									isCrossCurrencyTransfer
										? fees =>
												setDraft(current =>
													current ? { ...current, fees } : current,
												)
										: undefined
								}
								onIsHiddenChange={isHidden =>
									setDraft(current => (current ? { ...current, isHidden } : current))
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
									if (type === "TRANSFER" || type === "YIELD") setIsDebt(false);
									setDraft(current =>
										current
											? {
													...current,
													...getTransactionFormAccounts(current, type),
													paymentCreditCardId:
														type === "EXPENSE"
															? current.paymentCreditCardId
															: null,
													type,
												}
											: current,
									);
								}}
								showDescription={draft.type !== "YIELD"}
								showStore={draft.type === "EXPENSE"}
								storeName={draft.storeName ?? ""}
								tags={draft.tags}
								time={draft.time ?? ""}
								type={draft.type}
							/>
							{draft.type === "EXPENSE" ? (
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
									required={item.requiresPaymentCard}
									searchable
									value={draft.paymentCreditCardId ?? ""}
								/>
							) : null}
							{draft.type !== "TRANSFER" &&
							draft.type !== "YIELD" &&
							!draft.paymentCreditCardId ? (
								<div className="grid gap-3 rounded-2xl border p-3">
									<CheckboxField
										checkboxProps={{
											checked: isDebt,
											id: "edit-imported-transaction-is-debt",
											onCheckedChange: checked => setIsDebt(checked === true),
										}}
									>
										<span>Esta movimentação é de uma dívida</span>
									</CheckboxField>
									{isDebt ? (
										<DebtSplitEditor
											amount={draft.amount}
											currencyCode={currencyCode}
											onChange={setDebtSplit}
											showParticipantDescriptions={draft.type === "EXPENSE"}
											value={debtSplit}
										/>
									) : null}
								</div>
							) : null}
							<CustomSelect
								label={
									draft.type === "INCOME" || draft.type === "YIELD"
										? "Conta de destino"
										: "Conta de origem"
								}
								onValueChange={accountId =>
									setDraft(current =>
										current
											? current.type === "INCOME" || current.type === "YIELD"
												? { ...current, destinationFinancialAccountId: accountId }
												: {
														...current,
														destinationAmount: null,
														originFinancialAccountId: accountId,
													}
											: current,
									)
								}
								options={primaryAccounts.map(account => ({
									label: accountLabel(account),
									value: account.id,
								}))}
								placeholder="Selecione a conta"
								required
								searchable
								value={primaryAccountId ?? ""}
							/>
							{draft.type === "TRANSFER" ? (
								<CustomSelect
									label="Conta de destino"
									onValueChange={destinationFinancialAccountId =>
										setDraft(current =>
											current
												? {
														...current,
														destinationAmount: null,
														destinationFinancialAccountId,
													}
												: current,
										)
									}
									options={balanceDestinationAccounts
										.filter(account => account.id !== draft.originFinancialAccountId)
										.map(account => ({
											label: accountLabel(account),
											value: account.id,
										}))}
									placeholder="Selecione o destino"
									required
									searchable
									value={draft.destinationFinancialAccountId ?? ""}
								/>
							) : null}
						</div>
					</div>
				</DialogBody>
				<DialogFooter>
					<Button className="cursor-pointer" onClick={() => onOpenChange(false)} variant="outline">
						Descartar
					</Button>
					<Button
						className="cursor-pointer disabled:cursor-not-allowed"
						disabled={
							!draft.amount ||
							(item.requiresPaymentCard &&
								(draft.type !== "EXPENSE" || !draft.paymentCreditCardId)) ||
							!primaryAccountId ||
							(isDebt && !calculateDebtSplit(draft.amount, debtSplit, currencyCode)) ||
							(draft.type === "TRANSFER" && !draft.destinationFinancialAccountId) ||
							(isCrossCurrencyTransfer && !draft.destinationAmount) ||
							(isCrossCurrencyTransfer &&
								fees.some(
									fee =>
										!fee.name.trim() ||
										!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(fee.amount)),
								)) ||
							pending
						}
						onClick={() =>
							onSubmit({
								...draft,
								debtSplit: isDebt ? debtSplit : null,
								description,
								destinationAmount: isCrossCurrencyTransfer ? draft.destinationAmount : null,
								fees: isCrossCurrencyTransfer ? fees : [],
								time: draft.time || null,
							})
						}
					>
						{pending ? <CatSpinner size={20} /> : null}
						{pending ? "Salvando…" : "Salvar"}
					</Button>
				</DialogFooter>
			</ImportDialogContent>
		</ImportDialog>
	);
}
