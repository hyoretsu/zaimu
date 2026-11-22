import { z } from "zod";
import type { Transaction } from "@/lib/api";
import { viewDateRange, type ViewParameter, viewString } from "@/lib/view-state";

export interface TransactionFilters {
	accountId: string;
	tag: string;
	dateRange: { endDate?: string; startDate?: string };
	search: string;
	source: "all" | NonNullable<Transaction["source"]>;
	type: "all" | Transaction["type"];
	visibility: "all" | "hidden" | "visible";
}

export const initialTransactionFilters: TransactionFilters = {
	accountId: "all",
	dateRange: {},
	search: "",
	source: "all",
	tag: "all",
	type: "all",
	visibility: "visible",
};

export interface TransactionQueryFilters {
	tag?: string;
	endDate?: string;
	financialAccountId?: string;
	search?: string;
	source?: NonNullable<Transaction["source"]>;
	startDate?: string;
	type?: Transaction["type"];
	visibility?: Exclude<TransactionFilters["visibility"], "all">;
}

export function toTransactionQueryFilters(filters: TransactionFilters): TransactionQueryFilters {
	return {
		...(filters.accountId !== "all" && { financialAccountId: filters.accountId }),
		...(filters.tag !== "all" && { tag: filters.tag }),
		...filters.dateRange,
		...(filters.search && { search: filters.search }),
		...(filters.source !== "all" && { source: filters.source }),
		...(filters.type !== "all" && { type: filters.type }),
		...(filters.visibility !== "all" && { visibility: filters.visibility }),
	};
}

export function countActiveTransactionFilters(filters: TransactionFilters) {
	return [
		Boolean(filters.search),
		Boolean(filters.dateRange.startDate || filters.dateRange.endDate),
		filters.type !== initialTransactionFilters.type,
		filters.source !== initialTransactionFilters.source,
		filters.visibility !== initialTransactionFilters.visibility,
		filters.accountId !== initialTransactionFilters.accountId,
		filters.tag !== initialTransactionFilters.tag,
	].filter(Boolean).length;
}

export const transactionFiltersSchema = z.object({
	accountId: viewString,
	dateRange: viewDateRange,
	search: viewString,
	source: z.enum(["all", "FINANCIAL_ACCOUNT", "CREDIT_CARD"]),
	tag: viewString,
	type: z.enum(["all", "INCOME", "EXPENSE", "TRANSFER"]),
	visibility: z.enum(["all", "hidden", "visible"]),
});

export const transactionFilterParameters: ViewParameter[] = [
	{ parameter: "account", path: "accountId" },
	{ parameter: "tag", path: "tag" },
	{ parameter: "startDate", path: "dateRange.startDate" },
	{ parameter: "endDate", path: "dateRange.endDate" },
	{ parameter: "search", path: "search" },
	{ parameter: "source", path: "source" },
	{ parameter: "type", path: "type" },
	{ parameter: "visibility", path: "visibility" },
];
