import { type ReactNode, useState } from "react";
import {
	LuCheck,
	LuChevronDown,
	LuChevronUp,
	LuCircleAlert,
	LuLandmark,
	LuLink,
	LuPencil,
	LuShieldOff,
} from "react-icons/lu";
import {
	AssociateImportedRecurrenceDialog,
	type PendingImportRecurrence,
} from "@/components/recurrences/AssociateImportedRecurrenceDialog";
import { ImportItemDateTime, TransactionListItem } from "@/components/transactions";
import { Button } from "@/components/ui/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import type { Transaction, TransactionImportItem } from "@/lib/api";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { getTransactionTitle } from "@/lib/transaction-title";
import { TransferSuggestionActions } from "./TransferSuggestionActions";

export function ImportReviewTransactionItem({
	collapsed,
	disabled,
	importId,
	pending = false,
	isIgnoringDuplicate,
	item,
	accountNames,
	aiSuggestions,
	onApprove,
	recurrence,
	onRecurrenceChange,
	onCollapsedChange,
	onEdit,
	onIgnoreDuplicate,
	onViewTransferSuggestion,
	onResolveDuplicate,
	transaction,
}: {
	accountNames: Map<string, string>;
	aiSuggestions?: ReactNode;
	collapsed: boolean;
	disabled: boolean;
	importId?: string;
	pending?: boolean;
	isIgnoringDuplicate: boolean;
	item: TransactionImportItem;
	onApprove: () => void;
	recurrence?: PendingImportRecurrence;
	onRecurrenceChange: (recurrence: PendingImportRecurrence) => void;
	onCollapsedChange: (collapsed: boolean) => void;
	onEdit: () => void;
	onIgnoreDuplicate: () => void;
	onViewTransferSuggestion: (suggestion: TransactionImportItem["transferSuggestions"][number]) => void;
	onResolveDuplicate: () => void;
	transaction: Transaction;
}) {
	const [associating, setAssociating] = useState(false);
	const formatCurrency = (value: number) =>
		createCurrencyFormatter(transaction.bookingCurrency ?? "BRL").format(value);
	const amountPrefix =
		Number(transaction.amount) === 0
			? ""
			: transaction.type === "INCOME"
				? "+"
				: transaction.type === "EXPENSE"
					? "−"
					: "";
	const amountColor = transaction.type === "INCOME" ? "text-emerald-600" : "text-rose-600";
	const expandLabel = `Expandir ${getTransactionTitle(transaction)}`;
	const collapseLabel = `Minimizar ${getTransactionTitle(transaction)}`;
	if (collapsed) {
		return (
			<div className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
				<div
					className={`bg-muted flex size-9 shrink-0 items-center justify-center rounded-xl ${amountColor}`}
				>
					<LuLandmark aria-hidden="true" />
				</div>
				<div className="min-w-0 flex-1">
					<p className="truncate text-sm font-medium">{getTransactionTitle(transaction)}</p>
					<span aria-live="polite" className="text-muted-foreground text-xs">
						{pending ? "Processando..." : "Pendente de aprovação"}
					</span>
				</div>
				<div className="flex shrink-0 items-center gap-3">
					<p className={`text-sm font-semibold ${amountColor}`}>
						{amountPrefix}
						{formatCurrency(Number(transaction.amount))}
					</p>
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								aria-expanded={false}
								aria-label={expandLabel}
								className="cursor-pointer"
								onClick={() => onCollapsedChange(false)}
								size="icon-xs"
								variant="outline"
							>
								<LuChevronDown aria-hidden="true" />
							</Button>
						</TooltipTrigger>
						<TooltipContent>{expandLabel}</TooltipContent>
					</Tooltip>
				</div>
			</div>
		);
	}

	return (
		<>
			<TransactionListItem
				actionItems={[
					...(importId &&
					!item.duplicateReason &&
					!item.duplicates.length &&
					["INCOME", "EXPENSE", "TRANSFER"].includes(transaction.type)
						? [
								{
									disabled,
									icon: <LuLink />,
									onClick: () => setAssociating(true),
									text: recurrence ? "Alterar recorrência" : "Associar a recorrência",
								},
							]
						: []),
					...(item.duplicates.length
						? [
								{
									disabled: disabled || isIgnoringDuplicate,
									icon: <LuCircleAlert />,
									onClick: onResolveDuplicate,
									text: "Resolver duplicata",
								},
							]
						: []),
					...(item.duplicateReason
						? [
								{
									disabled: disabled || isIgnoringDuplicate,
									icon: <LuShieldOff />,
									onClick: onIgnoreDuplicate,
									text: "Ignorar alerta",
								},
							]
						: []),
					...(!item.duplicateReason
						? [
								{
									color: "default" as const,
									disabled,
									icon: pending ? <CatSpinner size={20} /> : <LuCheck />,
									onClick: onApprove,
									text: "Aprovar",
								},
							]
						: []),
					{
						disabled: disabled || isIgnoringDuplicate,
						icon: <LuPencil />,
						onClick: onEdit,
						text: "Editar",
					},
					{
						ariaLabel: collapseLabel,
						icon: <LuChevronUp />,
						onClick: () => onCollapsedChange(true),
						text: "Minimizar",
					},
				]}
				forceCompactActions
				metadataPrefix={
					<div className="space-y-2">
						<TransferSuggestionActions
							accountNames={accountNames}
							disabled={disabled || isIgnoringDuplicate}
							onView={onViewTransferSuggestion}
							suggestions={item.transferSuggestions}
						/>
						{aiSuggestions}
						<div className="flex flex-wrap items-center gap-1.5">
							<ImportItemDateTime time={item.time} />
							{recurrence ? (
								<span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs">
									<LuLink /> {recurrence.name}
								</span>
							) : null}
							{item.duplicateReason ? (
								<span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700">
									<LuCircleAlert /> Possível duplicata
								</span>
							) : null}
							{item.isReconciled ? (
								<span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-700">
									<LuCheck /> Conciliada
								</span>
							) : null}
						</div>
					</div>
				}
				transaction={transaction}
			/>
			{associating && importId && (
				<AssociateImportedRecurrenceDialog
					date={transaction.date}
					onOpenChange={setAssociating}
					onSelect={onRecurrenceChange}
					target={{ ...transaction, id: item.id, kind: "TRANSACTION" }}
				/>
			)}
		</>
	);
}
