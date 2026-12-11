import type { Transaction } from "@/lib/api";

export interface TransferSuggestionPair {
	counterpart: Transaction;
	transaction: Transaction;
}

export type TransferSuggestionOutcome = "accepted" | "rejected";
