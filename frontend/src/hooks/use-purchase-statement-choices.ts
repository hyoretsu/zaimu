import { useQuery } from "@tanstack/react-query";
import type { CardCalendar } from "@zaimu/finance/credit-card";
import { useMemo } from "react";
import { dataService } from "@/lib/dataService";
import { purchaseStatementChoices } from "@/lib/purchase-statement-choices";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";

/** Statement options for a purchase date, based on the card's real statements and its calendar. */
export function usePurchaseStatementChoices(card: (CardCalendar & { id: string }) | undefined, date: string) {
	const identity = useCacheIdentity();
	const statements = useQuery({
		enabled: Boolean(identity) && Boolean(card),
		queryFn: () => dataService.creditCards.getStatements(card!.id),
		queryKey: [...queryKeys.creditCards.all(identity!), "statement-choices", card?.id],
	});
	return useMemo(
		() =>
			card && statements.data
				? purchaseStatementChoices(
						card,
						date,
						statements.data.map(item => ({
							dueDate: item.dueDate.slice(0, 10),
							statementDate: item.statementDate.slice(0, 10),
						})),
					)
				: null,
		[card, date, statements.data],
	);
}
