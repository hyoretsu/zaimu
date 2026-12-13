import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import type { CreditCardImport, CreditCardImportItem, CreditCardImportSummary } from "./api";
import { type CacheIdentity, queryKeys } from "./query-cache";
import { expectLocalEcho } from "./realtime";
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

/** A review action's response: what it left of the import, applied to the cache instead of re-reading it. */
export interface CreditCardImportReviewChange {
	finished: boolean;
	pendingItemCount: number;
	removedItemIds?: readonly string[];
	/** Rows the action changed, as the import page shows them. */
	items?: readonly CreditCardImportItem[];
	dueDate?: string;
	statementDate?: string;
}

/**
 * Applies a review action's response to the open review (every loaded page) and to the pending list. A row on a
 * page not loaded yet is left to that page's read. Grouped approvals and discards may resolve out of order
 * (a batch runs them concurrently), and they only ever lower the count, so a response that removes rows never
 * raises it back; the next read of the import corrects anything else.
 */
export function applyCreditCardImportReviewChange(
	client: QueryClient,
	identity: CacheIdentity,
	importId: string,
	change: CreditCardImportReviewChange,
) {
	if (change.finished) return finishCreditCardImportReview(client, identity, importId);
	const removed = new Set(change.removedItemIds);
	const changed = new Map(change.items?.map(item => [item.id, item]));
	const nextCount = (current: number) =>
		removed.size ? Math.min(current, change.pendingItemCount) : change.pendingItemCount;
	const dates = {
		...(change.dueDate && { dueDate: change.dueDate }),
		...(change.statementDate && { statementDate: change.statementDate }),
	};
	client.setQueryData<InfiniteData<CreditCardImport>>(
		queryKeys.creditCardImports.detail(identity, importId),
		current =>
			current && {
				...current,
				pages: current.pages.map(page => ({
					...page,
					...dates,
					items: page.items.flatMap(item =>
						removed.has(item.id) ? [] : [changed.get(item.id) ?? item],
					),
					pendingItemCount: nextCount(page.pendingItemCount),
				})),
			},
	);
	const summary = client
		.getQueryData<CreditCardImportSummary[]>(queryKeys.creditCardImports.pending(identity))
		?.find(item => item.id === importId);
	if (summary)
		upsertPendingCreditCardImport(client, identity, {
			...summary,
			...dates,
			pendingItemCount: nextCount(summary.pendingItemCount),
		});
}

/** A fully reviewed import leaves the pending list and its review is dropped; nothing is re-read. */
export function finishCreditCardImportReview(client: QueryClient, identity: CacheIdentity, importId: string) {
	client.removeQueries({ exact: true, queryKey: queryKeys.creditCardImports.detail(identity, importId) });
	client.setQueryData<CreditCardImportSummary[]>(queryKeys.creditCardImports.pending(identity), current =>
		current?.filter(item => item.id !== importId),
	);
}

const reviewCorrelationIds = new Map<string, string>();

/**
 * One correlation id per reviewed import in this page load: its actions still share a batch (the id is part of
 * the batch context), and the server's echo of any of them is recognized as already applied here.
 */
export function creditCardImportReviewCorrelationId(importId: string) {
	let id = reviewCorrelationIds.get(importId);
	if (!id) {
		id = crypto.randomUUID();
		reviewCorrelationIds.set(importId, id);
	}
	expectLocalEcho(id);
	return id;
}
