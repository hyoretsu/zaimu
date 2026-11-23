import type { ReactNode } from "react";
import { LuDollarSign, LuLandmark, LuPencil, LuTrash2 } from "react-icons/lu";
import { MoneyFees } from "@/components/currency";
import { NetworkName } from "@/components/network-suggestions";
import { AssociateRecurrenceButton } from "@/components/recurrences";
import { isForeign, isReadOnly, OwnerBadge, useOwnerStripe } from "@/components/sharing";
import { ListItemLayout } from "@/components/ui/ListItemLayout";
import type { Transaction } from "@/lib/api";
import { formatDebtSplitBadge } from "@/lib/debt-split";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { getTransactionTitle } from "@/lib/transaction-title";
import { cn } from "@/lib/utils";
import { TransactionNetworks } from "../TransactionNetworks";
import { InstallmentPurchaseDetails } from "./InstallmentPurchaseDetails";
import { type ItemAction, ItemActions } from "./ItemActions";
import { type TransactionBadgeAccount, TransactionBadges } from "./TransactionBadges";

export function TransactionListItem({
	additionalActionItems,
	actionItems,
	amount,
	className,
	forceCompactActions = false,
	deleting = false,
	icon,
	metadataPrefix,
	onDelete,
	onEdit,
	perspectiveAccountId,
	showAccountBadge = true,
	title,
	transaction,
}: {
	additionalActionItems?: ItemAction[];
	actionItems?: ItemAction[];
	amount?: ReactNode;
	className?: string;
	deleting?: boolean;
	forceCompactActions?: boolean;
	icon?: ReactNode;
	metadataPrefix?: ReactNode;
	onDelete?: () => void;
	onEdit?: () => void;
	perspectiveAccountId?: string;
	showAccountBadge?: boolean;
	title?: ReactNode;
	transaction: Transaction;
}) {
	const ownerStripe = useOwnerStripe();
	const currencyCode = transaction.bookingCurrency ?? "BRL";
	const formatCurrency = (value: number) => createCurrencyFormatter(currencyCode).format(value);
	const isCreditCardPurchase = transaction.source === "CREDIT_CARD";
	const transferDirection =
		transaction.type !== "TRANSFER" || !perspectiveAccountId
			? undefined
			: transaction.destinationFinancialAccountId === perspectiveAccountId
				? "INCOME"
				: transaction.originFinancialAccountId === perspectiveAccountId
					? "EXPENSE"
					: undefined;
	const displayType = transferDirection ?? transaction.type;
	const amountPrefix =
		Number(transaction.amount) === 0
			? ""
			: displayType === "INCOME"
				? "+"
				: displayType === "EXPENSE"
					? "−"
					: "";
	const amountColor = isCreditCardPurchase
		? "text-primary"
		: displayType === "INCOME"
			? "text-emerald-600"
			: displayType === "EXPENSE"
				? "text-rose-600"
				: "text-primary";
	const isCreditCard = transaction.source === "CREDIT_CARD";
	const originName = transaction.originName || transaction.sourceName;
	const destinationName =
		transaction.destinationName || (transaction.type === "INCOME" ? transaction.sourceName : undefined);
	// A detached transfer lost the link to the account that moved to someone else; say so instead of a generic name.
	const otherPersonAccount = transaction.detachedKind ? "Conta de outra pessoa" : "Conta sem vínculo";
	// The other side of a transfer that crossed to another person: their account when shared, else the person.
	const counterpart: TransactionBadgeAccount | undefined = transaction.counterpartFinancialAccountId
		? transaction.counterpartAccountName
			? { id: transaction.counterpartFinancialAccountId, name: transaction.counterpartAccountName }
			: {
					id: transaction.counterpartFinancialAccountId,
					name: transaction.counterpartOwnerName || "Outra pessoa",
					person: {
						image: transaction.counterpartOwnerImage ?? undefined,
						name: transaction.counterpartOwnerName || "Outra pessoa",
					},
				}
		: undefined;
	const ownSide: TransactionBadgeAccount = {
		id: transaction.originFinancialAccountId || transaction.destinationFinancialAccountId || "account",
		name:
			(transaction.originFinancialAccountId ? originName : destinationName) ||
			(transaction.originFinancialAccountId ? "Conta de origem" : "Conta de destino"),
		rewardsKind:
			(transaction.originFinancialAccountId
				? transaction.originAccountRewardsKind
				: transaction.destinationAccountRewardsKind) ?? undefined,
		type:
			(transaction.originFinancialAccountId
				? transaction.originAccountType
				: transaction.destinationAccountType) ?? undefined,
	};
	const accounts: TransactionBadgeAccount[] =
		transaction.type === "TRANSFER" && counterpart
			? transaction.originFinancialAccountId
				? [ownSide, counterpart]
				: [counterpart, ownSide]
			: transaction.type === "TRANSFER"
				? [
						{
							id: transaction.originFinancialAccountId || "origin",
							name:
								originName ||
								(transaction.originFinancialAccountId
									? "Conta de origem"
									: otherPersonAccount),
							rewardsKind: transaction.originAccountRewardsKind ?? undefined,
							type: transaction.originAccountType ?? undefined,
						},
						{
							id: transaction.destinationFinancialAccountId || "destination",
							name:
								destinationName ||
								(transaction.destinationFinancialAccountId
									? "Conta de destino"
									: otherPersonAccount),
							rewardsKind: transaction.destinationAccountRewardsKind ?? undefined,
							type: transaction.destinationAccountType ?? undefined,
						},
					]
				: [
						{
							id:
								transaction.originFinancialAccountId ||
								transaction.destinationFinancialAccountId ||
								"account",
							name:
								(transaction.type === "INCOME" ? destinationName : originName) ||
								"Conta sem nome",
							rewardsKind:
								(transaction.type === "INCOME"
									? transaction.destinationAccountRewardsKind
									: transaction.originAccountRewardsKind) ?? undefined,
							type: isCreditCard
								? "CREDIT_CARD"
								: ((transaction.type === "INCOME"
										? transaction.destinationAccountType
										: transaction.originAccountType) ?? undefined),
						},
					];
	const detachedLabel = transaction.detachedKind
		? transaction.detachedKind === "CARD_PAYMENT"
			? "Pagamento de fatura separado"
			: "Histórico separado"
		: undefined;
	const tags = transaction.tags;
	const creditCardPayment =
		transaction.source !== "CREDIT_CARD" && transaction.paymentCreditCardId
			? {
					cardId: transaction.paymentCreditCardId,
					cardName: transaction.creditCardName || "Cartão de crédito",
					statementDate: transaction.creditCardStatementDate ?? undefined,
				}
			: undefined;

	const defaultActionItems: ItemAction[] = [
		...(onEdit
			? [
					{
						disabled: deleting,
						icon: <LuPencil />,
						onClick: onEdit,
						text: "Editar",
					},
				]
			: []),
		...(onDelete
			? [
					{
						color: "destructive" as const,
						confirmation: `Excluir ${isCreditCardPurchase ? "esta compra" : "esta transação"} permanentemente?`,
						confirmIcon: <LuTrash2 />,
						disabled: deleting,
						icon: <LuTrash2 />,
						onConfirm: onDelete,
						text: "Excluir",
					},
				]
			: []),
	];
	const readOnly = isReadOnly(transaction);
	const allActionItems = readOnly
		? (actionItems ?? [...(additionalActionItems ?? [])]).filter(action => action.readOnlyAllowed)
		: (actionItems ?? [...(additionalActionItems ?? []), ...defaultActionItems]);
	const showAssociateRecurrence = !readOnly && Boolean(onEdit || onDelete) && !transaction.isRefund;
	// The recurrence link button is always icon-only, so it counts toward the 3+ actions rule.
	const compactActions =
		forceCompactActions || allActionItems.length + (showAssociateRecurrence ? 1 : 0) >= 3;

	return (
		<ListItemLayout
			actions={
				allActionItems.length ? (
					<div className="flex flex-wrap items-center justify-end gap-2">
						{showAssociateRecurrence && (
							<AssociateRecurrenceButton
								date={transaction.date}
								disabled={deleting}
								target={{
									...transaction,
									id: isCreditCardPurchase
										? (transaction.parentId ?? transaction.id)
										: transaction.id,
									kind: isCreditCardPurchase ? "PURCHASE" : "TRANSACTION",
								}}
							/>
						)}
						<ItemActions actions={allActionItems} forceCompact={compactActions} />
					</div>
				) : undefined
			}
			amount={
				<div className="flex flex-col items-end">
					{amount ??
						(isCreditCardPurchase && transaction.isRefund ? (
							<p className="font-bold whitespace-nowrap text-emerald-600">
								{Number(transaction.amount) === 0 ? "" : "+"}
								{formatCurrency(Number(transaction.amount))}
							</p>
						) : isCreditCardPurchase &&
						  transaction.installments &&
						  transaction.installmentAmount ? (
							<InstallmentPurchaseDetails
								currencyCode={currencyCode}
								installmentAmount={Number(transaction.installmentAmount)}
								installments={transaction.installments}
								totalAmount={Number(transaction.amount)}
							/>
						) : (
							<p className={`font-bold whitespace-nowrap ${amountColor}`}>
								{amountPrefix}
								{formatCurrency(Number(transaction.amount))}
							</p>
						))}
					<TransactionNetworks transaction={transaction} />
					<MoneyFees
						currency={transaction.currency ?? currencyCode}
						fees={transaction.fees}
						renderNetwork={networkId => <NetworkName networkId={networkId} />}
					/>
				</div>
			}
			className={cn(className, ownerStripe(transaction))}
			icon={
				icon ?? (
					<div
						className={`bg-muted flex size-11 shrink-0 items-center justify-center rounded-2xl ${amountColor}`}
					>
						{isCreditCardPurchase ? (
							<LuDollarSign aria-hidden="true" />
						) : (
							<LuLandmark aria-hidden="true" />
						)}
					</div>
				)
			}
			metadata={
				<div className="min-w-0 space-y-3">
					{metadataPrefix ? <div>{metadataPrefix}</div> : null}
					<TransactionBadges
						accounts={showAccountBadge ? accounts : []}
						creditCardPayment={creditCardPayment}
						debtPersonName={formatDebtSplitBadge(
							transaction.debtSplitSummary ?? transaction.debtSplit,
						)}
						detachedLabel={detachedLabel}
						isRecurring={Boolean(transaction.recurrenceId)}
						isSynced={transaction.isSynced ?? Boolean(transaction.externalIds?.length)}
						storeName={transaction.storeName}
						tags={tags}
					/>
				</div>
			}
			title={
				<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
					{title ?? (
						<p className="min-w-0 flex-1 basis-32 truncate leading-6 font-semibold">
							{getTransactionTitle(transaction)}
						</p>
					)}
					{isForeign(transaction) && (
						<OwnerBadge
							access={transaction.access ?? "OWNER"}
							ownerId={transaction.ownerId ?? ""}
						/>
					)}
				</div>
			}
		/>
	);
}
