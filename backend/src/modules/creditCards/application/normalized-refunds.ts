import {
	addAnticipatedBookRefund,
	addBookRefund,
	removeBookRefund,
	updateBookRefund,
} from "@zaimu/finance/credit-book";
import type { RefundPolicy } from "@zaimu/finance/credit-refund";
import { mutateCreditBook, resolveBookPurchase } from "./normalized-credit-book";

export interface RefundMutationContext {
	cardId: string;
	purchaseId: string;
	userId: string;
}
export async function createNormalizedRefund(
	context: RefundMutationContext,
	input: {
		amount?: number;
		creditDate?: string;
		policy?: RefundPolicy;
		canceledInstallmentNumbers?: number[];
		/** Anticipate the open installments into the refund's invoice before crediting it. */
		anticipate?: boolean;
	},
) {
	return mutateCreditBook(context.userId, context.cardId, book => {
		const purchaseId = resolveBookPurchase(book, context.purchaseId).id;
		const { anticipate, ...refund } = input;
		return anticipate
			? addAnticipatedBookRefund(book, purchaseId, refund)
			: addBookRefund(book, purchaseId, refund);
	});
}
export async function editNormalizedRefund(
	context: RefundMutationContext,
	refundId: string,
	changes: { amount?: number; creditDate?: string; canceledInstallmentNumbers?: number[] },
) {
	return mutateCreditBook(context.userId, context.cardId, book =>
		updateBookRefund(book, resolveBookPurchase(book, context.purchaseId).id, refundId, changes),
	);
}
export async function deleteNormalizedRefund(context: RefundMutationContext, refundId: string) {
	return mutateCreditBook(context.userId, context.cardId, book =>
		removeBookRefund(book, resolveBookPurchase(book, context.purchaseId).id, refundId),
	);
}
