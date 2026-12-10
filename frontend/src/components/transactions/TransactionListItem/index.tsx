import type { ReactNode } from "react";
import {
	LuArrowDownLeft,
	LuArrowLeftRight,
	LuArrowUpRight,
	LuCreditCard,
	LuPencil,
	LuTrash2,
} from "react-icons/lu";
import { MoneyFees } from "@/components/currency";
import { NetworkName } from "@/components/network-suggestions";
import { isForeign, isReadOnly, OwnerBadge, useOwnerStripe } from "@/components/sharing";
import { ListItemLayout } from "@/components/ui/ListItemLayout";
import { useAccountNicknames } from "@/hooks/use-account-nicknames";
import type { Transaction } from "@/lib/api";
import { formatDebtSplitBadge } from "@/lib/debt-split";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { getTransactionTitle } from "@/lib/transaction-title";
import { cn } from "@/lib/utils";
import { SyncedIndicator } from "../SyncedIndicator";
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
	showOwner = true,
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
	showOwner?: boolean;
	title?: ReactNode;
	transaction: Transaction;
}) {
	const ownerStripe = useOwnerStripe();
	const nicknames = useAccountNicknames();
	const currencyCode = transaction.bookingCurrency ?? "BRL";
	const formatCurrency = (value: number) =>
		createCurrencyFormatter(currencyCode, undefined, { exact: transaction.type === "TRANSFER" }).format(
			value,
		);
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
			? "text-emerald-400"
			: displayType === "EXPENSE"
				? "text-rose-400"
				: "text-primary";
	const iconTile = isCreditCardPurchase
		? "border-[oklch(0.7_0.18_285/.3)] bg-[oklch(0.55_0.2_285/.16)]"
		: displayType === "INCOME"
			? "border-emerald-400/25 bg-emerald-400/10"
			: displayType === "EXPENSE"
				? "border-rose-400/25 bg-rose-400/10"
				: "border-[oklch(0.7_0.18_285/.3)] bg-[oklch(0.55_0.2_285/.16)]";
	const TypeIcon = isCreditCardPurchase
		? LuCreditCard
		: displayType === "INCOME"
			? LuArrowDownLeft
			: displayType === "EXPENSE"
				? LuArrowUpRight
				: LuArrowLeftRight;
	const isCreditCard = transaction.source === "CREDIT_CARD";
	const originName =
		(transaction.originFinancialAccountId
			? nicknames.get(transaction.originFinancialAccountId)
			: undefined) ||
		transaction.originName ||
		transaction.sourceName;
	const destinationName =
		(transaction.destinationFinancialAccountId
			? nicknames.get(transaction.destinationFinancialAccountId)
			: undefined) ||
		transaction.destinationName ||
		(transaction.type === "INCOME" ? transaction.sourceName : undefined);
	// The other side of a transfer that crossed to another person is an ordinary account badge while the viewer
	// can still see that account (the viewer's own nickname wins); once access ends only the person remains.
	const counterpartPersonName = transaction.counterpartOwnerName || "Outra pessoa";
	const counterpartAccountLabel =
		(transaction.counterpartFinancialAccountId
			? nicknames.get(transaction.counterpartFinancialAccountId)
			: undefined) || transaction.counterpartAccountName;
	const counterpart: TransactionBadgeAccount | undefined = transaction.counterpartFinancialAccountId
		? counterpartAccountLabel
			? {
					id: transaction.counterpartFinancialAccountId,
					name: counterpartAccountLabel,
					type: (transaction.counterpartAccountType ?? undefined) as
						TransactionBadgeAccount["type"] | undefined,
				}
			: {
					id: transaction.counterpartFinancialAccountId,
					name: counterpartPersonName,
					person: {
						image: transaction.counterpartOwnerImage ?? undefined,
						name: counterpartPersonName,
					},
				}
		: undefined;
	const otherPerson = (id: string): TransactionBadgeAccount => ({
		id,
		name: "Outra pessoa",
		person: { name: "Outra pessoa" },
	});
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
						transaction.originFinancialAccountId
							? {
									id: transaction.originFinancialAccountId,
									name: originName || "Conta de origem",
									rewardsKind: transaction.originAccountRewardsKind ?? undefined,
									type: transaction.originAccountType ?? undefined,
								}
							: otherPerson("origin"),
						transaction.destinationFinancialAccountId
							? {
									id: transaction.destinationFinancialAccountId,
									name: destinationName || "Conta de destino",
									rewardsKind: transaction.destinationAccountRewardsKind ?? undefined,
									type: transaction.destinationAccountType ?? undefined,
								}
							: otherPerson("destination"),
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
	const detachedLabel =
		transaction.detachedKind === "CARD_PAYMENT" ? "Pagamento de fatura separado" : undefined;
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
	const compactActions = forceCompactActions || allActionItems.length >= 3;

	return (
		<ListItemLayout
			actions={
				allActionItems.length ? (
					<div className="flex flex-wrap items-center justify-end gap-2">
						<ItemActions actions={allActionItems} forceCompact={compactActions} />
					</div>
				) : undefined
			}
			amount={
				<div className="flex flex-col items-end">
					{amount ??
						(isCreditCardPurchase && transaction.isRefund ? (
							<p className="font-bold whitespace-nowrap text-emerald-400 tabular-nums">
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
							<p className={`font-bold whitespace-nowrap tabular-nums ${amountColor}`}>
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
			className={cn(className, showOwner && ownerStripe(transaction))}
			icon={
				icon ?? (
					<div
						className={`flex size-11 shrink-0 items-center justify-center rounded-2xl border ${iconTile} ${amountColor}`}
					>
						<TypeIcon aria-hidden="true" className="size-[18px]" />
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
						storeName={transaction.storeName}
						tags={tags}
					/>
				</div>
			}
			title={
				<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
					{title ?? (
						<p className="min-w-0 truncate leading-6 font-semibold">
							{getTransactionTitle(transaction)}
						</p>
					)}
					{(transaction.isSynced ?? Boolean(transaction.externalIds?.length)) ? (
						<SyncedIndicator />
					) : null}
					{showOwner && isForeign(transaction) && (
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
