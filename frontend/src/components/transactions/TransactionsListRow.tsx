import { memo, type ReactNode } from "react";
import type { Transaction } from "@/lib/api";
import { formatLocalTime } from "@/lib/date";
import { TransactionListItem } from "./TransactionListItem";

interface TransactionsListRowProps {
	deleting: boolean;
	onDeleteTransaction: (transaction: Transaction) => void | Promise<void>;
	onEditTransaction: (transaction: Transaction) => void;
	perspectiveAccountId?: string;
	showOwner?: boolean;
	transaction: Transaction;
	transactionMetadata?: (transaction: Transaction) => ReactNode;
}

/**
 * One statement row. Memoized so that unrelated parent state (open dialogs, pagination flags,
 * filters being typed) does not re-render every loaded row: only a changed transaction, pending
 * state or callback identity re-renders it, so callers should pass stable callbacks.
 */
export const TransactionsListRow = memo(function TransactionsListRow({
	deleting,
	onDeleteTransaction,
	onEditTransaction,
	perspectiveAccountId,
	showOwner,
	transaction,
	transactionMetadata,
}: TransactionsListRowProps) {
	const time = formatLocalTime(transaction.time);
	return (
		<TransactionListItem
			deleting={deleting}
			metadataPrefix={
				transactionMetadata?.(transaction) ??
				(time ? <span className="text-muted-foreground text-xs">{time}</span> : undefined)
			}
			onDelete={() => onDeleteTransaction(transaction)}
			onEdit={() => onEditTransaction(transaction)}
			perspectiveAccountId={perspectiveAccountId}
			showOwner={showOwner}
			transaction={transaction}
		/>
	);
});
