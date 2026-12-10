/** Cards per page of the wallet grid: two full rows on wide screens. */
export const WALLET_PAGE_SIZE = 6;

/** One page of the wallet: its items, the page clamped to the existing ones, and the 1-based range shown. */
export function walletPage<T>(items: readonly T[], page: number, size = WALLET_PAGE_SIZE) {
	const pageCount = Math.max(1, Math.ceil(items.length / size));
	const current = Math.min(Math.max(0, page), pageCount - 1);
	const start = current * size;
	const pageItems = items.slice(start, start + size);
	return { end: start + pageItems.length, items: pageItems, page: current, pageCount, start: start + 1 };
}

/** Page buttons: every page when few, otherwise the first, the last and the current one's neighbors with gaps. */
export function pageButtons(pageCount: number, page: number): (number | "gap")[] {
	if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index);
	const shown = [...new Set([0, page - 1, page, page + 1, pageCount - 1])]
		.filter(index => index >= 0 && index < pageCount)
		.sort((first, second) => first - second);
	return shown.flatMap((index, position) =>
		position > 0 && index - shown[position - 1]! > 1 ? ["gap" as const, index] : [index],
	);
}
