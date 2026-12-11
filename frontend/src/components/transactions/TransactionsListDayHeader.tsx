import { memo } from "react";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { TransactionDateHeader } from "./TransactionDateHeader";

interface TransactionsListDayHeaderProps {
	date: string;
	/** Current date: today's and future balances use the latest quote, since today's daily snapshot may not exist yet. */
	referenceDate: string;
	endingBalances?: Array<{ currency: string; amount: number | string }>;
	/** "Hoje", "Ontem" or "Futuro", shown as a pill beside the date. */
	relativeLabel?: string;
}

/** Day heading of the statement. Memoized on primitives and the balances array, not on a fresh element. */
export const TransactionsListDayHeader = memo(function TransactionsListDayHeader({
	date,
	referenceDate,
	endingBalances,
	relativeLabel,
}: TransactionsListDayHeaderProps) {
	return (
		<TransactionDateHeader
			date={date}
			endingBalance={
				endingBalances ? (
					<PreferredMoneyAmount
						date={date >= referenceDate ? "latest" : date}
						values={endingBalances}
					/>
				) : undefined
			}
			relativeLabel={relativeLabel}
		/>
	);
});
