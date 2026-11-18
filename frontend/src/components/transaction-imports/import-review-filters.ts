import type { TransactionImportItem } from "@/lib/api";

export interface ImportReviewFilters {
	accountId: string;
	search: string;
	status: "all" | "clean" | "pending";
	type: "all" | TransactionImportItem["type"];
}

export const initialImportReviewFilters: ImportReviewFilters = {
	accountId: "all",
	search: "",
	status: "all",
	type: "all",
};

export function countActiveImportReviewFilters(filters: ImportReviewFilters) {
	return [
		Boolean(filters.search.trim()),
		filters.accountId !== initialImportReviewFilters.accountId,
		filters.status !== initialImportReviewFilters.status,
		filters.type !== initialImportReviewFilters.type,
	].filter(Boolean).length;
}

const normalize = (value: string) =>
	value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase();

export function filterImportItems(
	items: TransactionImportItem[],
	filters: ImportReviewFilters,
	accountNames: Map<string, string>,
) {
	const terms = normalize(filters.search.trim()).split(/\s+/).filter(Boolean);
	return items.filter(item => {
		if (filters.type !== "all" && item.type !== filters.type) return false;
		if (
			filters.accountId !== "all" &&
			item.originFinancialAccountId !== filters.accountId &&
			item.destinationFinancialAccountId !== filters.accountId
		)
			return false;
		const hasPending = Boolean(item.duplicateReason || item.duplicates.length);
		if (filters.status === "pending" && !hasPending) return false;
		if (filters.status === "clean" && hasPending) return false;
		if (!terms.length) return true;
		const haystack = normalize(
			[
				item.description,
				item.storeName,
				String(item.amount),
				String(item.amount).replace(".", ","),
				item.date.slice(0, 10),
				item.date.slice(0, 10).split("-").reverse().join("/"),
				item.time,
				item.originFinancialAccountId && accountNames.get(item.originFinancialAccountId),
				item.destinationFinancialAccountId && accountNames.get(item.destinationFinancialAccountId),
				...(item.tags ?? []).map(tag => tag.name),
			]
				.filter(Boolean)
				.join(" "),
		);
		return terms.every(term => haystack.includes(term));
	});
}
