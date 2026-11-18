import { distributePurchaseCents } from "@zaimu/finance/credit-purchase";
import { isGenericImportedRefund, matchingGenericRefundSource } from "@zaimu/finance/credit-refund";
import {
	correctedRefundInstallments,
	importedAnticipation,
	matchingAnticipatedTail,
	withoutImportedAnticipation,
} from "@zaimu/finance/imported-anticipation";

interface RefundSource {
	id: string;
	description: string;
	purchaseDate: string;
	refundableAmount: number;
	installments?: number;
	installmentAmountsCents?: readonly number[];
	storeName?: string | null;
	totalAmount: number;
}

const merchant = (value: string) =>
	withoutImportedAnticipation(value)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/gu, "")
		.toLowerCase()
		.replace(/^(?:reembolso|estorno|credito)\s*[-:]?\s*/u, "")
		.replace(/\s+bra$/u, "")
		.replace(/[^a-z0-9]/gu, "");

/** Suggest a unique original by its full total, with installment evidence when available. */
export function matchingRefundSource(
	item: {
		description: string;
		purchaseDate: string;
		installmentAmount: number;
		totalAmount?: number;
		installments?: number;
	},
	sources: RefundSource[],
) {
	const cancellation = importedAnticipation(item.description);
	const cents = Math.round(Math.abs(item.installmentAmount) * 100);
	const eligible = eligibleRefundSources(item, sources);
	if (cancellation) {
		// Manual choices may need amount correction; automatic suggestions still require an exact plan.
		const exact = eligible.filter(
			source =>
				Math.round(source.refundableAmount * 100) >= cents &&
				Boolean(
					matchingAnticipatedTail(
						item.description,
						source.installmentAmountsCents ??
							distributePurchaseCents(
								Math.round(source.totalAmount * 100),
								source.installments ?? 1,
							),
					),
				),
		);
		return eligible.length === 1 && exact.length === 1 ? exact[0] : undefined;
	}
	if (isGenericImportedRefund(item.description)) return matchingGenericRefundSource(item, eligible);
	const sameTotal = eligible.filter(source => Math.round(source.totalAmount * 100) === cents);
	const named = sameTotal.filter(
		source =>
			merchant(source.description).length >= 3 &&
			merchant(source.description) === merchant(item.description) &&
			source.purchaseDate.slice(0, 10) === item.purchaseDate.slice(0, 10),
	);
	if (named.length) return named.length === 1 ? named[0] : undefined;
	// Renamed originals no longer carry the bank's merchant text: accept the full total only when
	// the bank text starts with the purchase's store (e.g. "AMAZONMKTPLC*..." for store "Amazon").
	const byStore = sameTotal.filter(source => {
		const store = source.storeName ? merchant(source.storeName) : "";
		return store.length >= 3 && merchant(item.description).startsWith(store);
	});
	return byStore.length === 1 ? byStore[0] : undefined;
}

/** Refunds need sufficient corrected balance and enough installments for imported evidence. */
export function eligibleRefundSources<T extends RefundSource>(
	item: { description: string; installmentAmount: number; purchaseDate: string },
	sources: T[],
) {
	const cents = Math.round(Math.abs(item.installmentAmount) * 100);
	if (!Number.isSafeInteger(cents) || cents <= 0) return [];
	const cancellation = importedAnticipation(item.description);
	return sources.filter(source => {
		if (source.purchaseDate.slice(0, 10) > item.purchaseDate.slice(0, 10)) return false;
		const balance = Math.round(source.refundableAmount * 100);
		if (!Number.isSafeInteger(balance)) return false;
		if (!cancellation) return balance >= cents;
		const amounts =
			source.installmentAmountsCents ??
			distributePurchaseCents(Math.round(source.totalAmount * 100), source.installments ?? 1);
		if (amounts.length < cancellation.length) return false;
		const corrected = correctedRefundInstallments(item.description, amounts).reduce(
			(sum, amount) => sum + amount,
			0,
		);
		const refunded = Math.round(source.totalAmount * 100) - balance;
		return corrected - refunded >= cents;
	});
}
