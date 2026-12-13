import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import type { TransactionImport, TransactionImportItem, TransactionImportSummary } from "./api";
import { type CacheIdentity, queryKeys } from "./query-cache";

type ReviewPages = InfiniteData<TransactionImport>;

const dateKey = (item: Pick<TransactionImportItem, "date">) => item.date.slice(0, 10);

/** Server order of review rows: newest date first, then newest creation, then id descending. */
function compareItems(left: TransactionImportItem, right: TransactionImportItem) {
	const [leftDate, rightDate] = [dateKey(left), dateKey(right)];
	if (leftDate !== rightDate) return leftDate > rightDate ? -1 : 1;
	if (left.createdAt !== right.createdAt) return left.createdAt > right.createdAt ? -1 : 1;
	return left.id === right.id ? 0 : left.id > right.id ? -1 : 1;
}

/**
 * Puts the rows an item change returned in the loaded review pages. Only rows already loaded are replaced; a
 * row whose date changed moves to its place in the loaded window, or leaves it when it now sorts after the
 * last loaded day (the next page brings it, since the cursor points at that last row).
 */
export function withReplacedImportItems(data: ReviewPages, items: TransactionImportItem[]): ReviewPages {
	const loaded = new Map(data.pages.flatMap(page => page.items.map(item => [item.id, item] as const)));
	const changed = new Map(items.filter(item => loaded.has(item.id)).map(item => [item.id, item]));
	if (!changed.size) return data;
	const moved = [...changed.values()].filter(item => dateKey(item) !== dateKey(loaded.get(item.id)!));
	const movedIds = new Set(moved.map(item => item.id));
	const lastPage = data.pages.at(-1)!;
	const lastLoadedDate = lastPage.hasMore ? lastPage.items.at(-1)?.date.slice(0, 10) : undefined;
	const pages = data.pages.map(page => ({
		...page,
		items: page.items.flatMap(item => (movedIds.has(item.id) ? [] : [changed.get(item.id) ?? item])),
	}));
	for (const item of moved) {
		if (lastLoadedDate && dateKey(item) < lastLoadedDate) continue;
		const pageIndex = pages.findIndex(page =>
			page.items.some(existing => compareItems(item, existing) < 0),
		);
		const target = pages[pageIndex === -1 ? pages.length - 1 : pageIndex]!;
		const position = target.items.findIndex(existing => compareItems(item, existing) < 0);
		target.items =
			position === -1
				? [...target.items, item]
				: [...target.items.slice(0, position), item, ...target.items.slice(position)];
	}
	return { ...data, pages };
}

/** Drops approved rows from the loaded review pages; the first page's count covers the whole review. */
export function withoutImportItems(data: ReviewPages, itemIds: readonly string[]): ReviewPages {
	if (!itemIds.length) return data;
	const removed = new Set(itemIds);
	return {
		...data,
		pages: data.pages.map((page, index) => ({
			...page,
			items: page.items.filter(item => !removed.has(item.id)),
			pendingItemCount:
				index === 0 ? Math.max(0, page.pendingItemCount - itemIds.length) : page.pendingItemCount,
		})),
	};
}

/** Lowers a review's count in the pending list, keeping the server's order (fewest items first, newest first). */
export function withPendingImportCount(
	summaries: TransactionImportSummary[],
	importId: string,
	removedCount: number,
): TransactionImportSummary[] {
	const existing = summaries.find(summary => summary.id === importId);
	if (!existing || !removedCount) return summaries;
	const updated = { ...existing, pendingItemCount: Math.max(0, existing.pendingItemCount - removedCount) };
	const rest = summaries.filter(summary => summary.id !== importId);
	const position = rest.findIndex(
		summary =>
			summary.pendingItemCount > updated.pendingItemCount ||
			(summary.pendingItemCount === updated.pendingItemCount && summary.createdAt <= updated.createdAt),
	);
	return position === -1
		? [...rest, updated]
		: [...rest.slice(0, position), updated, ...rest.slice(position)];
}

/** Applies the rows an item edit or reconciliation returned to the open review, without refetching it. */
export function applyChangedImportItems(
	client: QueryClient,
	identity: CacheIdentity,
	importId: string,
	items: TransactionImportItem[],
) {
	client.setQueryData<ReviewPages>(queryKeys.transactionImports.detail(identity, importId), current =>
		current ? withReplacedImportItems(current, items) : current,
	);
	// An edited date can move the review's first or last day shown in the pending list: re-read it when next used.
	void client.invalidateQueries({
		exact: true,
		queryKey: queryKeys.transactionImports.pending(identity),
		refetchType: "none",
	});
}

/** Removes approved rows from the open review and lowers its pending counts as soon as the approval returns. */
export function removeApprovedImportItems(
	client: QueryClient,
	identity: CacheIdentity,
	importId: string,
	itemIds: readonly string[],
) {
	if (!itemIds.length) return;
	client.setQueryData<ReviewPages>(queryKeys.transactionImports.detail(identity, importId), current =>
		current ? withoutImportItems(current, itemIds) : current,
	);
	client.setQueryData<TransactionImportSummary[]>(
		queryKeys.transactionImports.pending(identity),
		current => (current ? withPendingImportCount(current, importId, itemIds.length) : current),
	);
	// The review's first and last dates in the pending list may have changed with the removed rows.
	void client.invalidateQueries({
		exact: true,
		queryKey: queryKeys.transactionImports.pending(identity),
		refetchType: "none",
	});
}
