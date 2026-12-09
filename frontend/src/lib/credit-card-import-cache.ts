import type { QueryClient } from "@tanstack/react-query";
import type { CreditCardImportSummary } from "./api";
import { type CacheIdentity, queryKeys } from "./query-cache";
import { refreshQueries } from "./refresh-queries";

/**
 * Puts a pending import the server just created (or added to) in the pending list, in the server's order:
 * fewest pending items first, newest first among equals. A list nobody loaded yet is left to its first read.
 */
export function upsertPendingCreditCardImport(
	client: QueryClient,
	identity: CacheIdentity,
	summary: CreditCardImportSummary,
) {
	client.setQueryData<CreditCardImportSummary[]>(queryKeys.creditCardImports.pending(identity), current => {
		if (!current) return current;
		const existing = current.find(item => item.id === summary.id);
		// Same count keeps its place: the import's creation date, the tie-breaker, did not change.
		if (existing?.pendingItemCount === summary.pendingItemCount)
			return current.map(item => (item.id === summary.id ? summary : item));
		const rest = current.filter(item => item.id !== summary.id);
		const position = rest.findIndex(item => item.pendingItemCount >= summary.pendingItemCount);
		return position === -1
			? [...rest, summary]
			: [...rest.slice(0, position), summary, ...rest.slice(position)];
	});
}

/** Re-reads the pending list when pushed imports could not be confirmed. */
export const refreshPendingCreditCardImports = (client: QueryClient, identity: CacheIdentity) =>
	refreshQueries(client, {
		queryKey: queryKeys.creditCardImports.pending(identity),
		refetchType: "active",
	});
