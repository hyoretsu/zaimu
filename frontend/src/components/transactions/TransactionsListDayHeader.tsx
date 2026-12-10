import { memo } from "react";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { TransactionDateHeader } from "./TransactionDateHeader";

interface TransactionsListDayHeaderProps {
	date: string;
	dateLabel: string;
	endingBalances?: Array<{ currency: string; amount: number | string }>;
	/** "Hoje", "Ontem" or "Futuro", shown as a pill beside the date. */
	relativeLabel?: string;
}

/** Day heading of the statement. Memoized on primitives and the balances array, not on a fresh element. */
export const TransactionsListDayHeader = memo(function TransactionsListDayHeader({
	date,
	dateLabel,
	endingBalances,
	relativeLabel,
}: TransactionsListDayHeaderProps) {
	return (
		<TransactionDateHeader
			dateLabel={dateLabel}
			endingBalance={
				endingBalances ? <PreferredMoneyAmount date={date} values={endingBalances} /> : undefined
			}
			relativeLabel={relativeLabel}
		/>
	);
});
