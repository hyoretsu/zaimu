import {
	addAnticipatedBookRefund,
	addBookRefund,
	removeBookRefund,
	updateBookRefund,
} from "@zaimu/finance/credit-book";
import type { RefundPolicy } from "@zaimu/finance/credit-refund";
import { currencyScale } from "@zaimu/finance/money";
import { calculateDebtSplitOrThrow } from "~/modules/debts/application";
import { HttpException } from "~/shared/errors";
import { mutateCreditBook, resolveBookPurchase } from "./normalized-credit-book";

type RefundDebtRule = Parameters<typeof addBookRefund>[2]["debtSplitRule"];

/** The people of a refund split can never receive more than the refunded amount. */
function assertRefundDebtRule(rule: RefundDebtRule, amountCents: number, currency: string | undefined) {
	if (!rule) return;
	const scale = currencyScale(currency);
	const split = calculateDebtSplitOrThrow(amountCents / scale, rule, currency ?? "BRL");
	const distributed = split.participants.reduce((sum, p) => sum + Math.round(p.amount * scale), 0);
	if (distributed > amountCents)
		throw new HttpException("O rateio do reembolso excede o valor reembolsado", 400);
}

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
		debtSplitRule?: RefundDebtRule;
		/** Anticipate the open installments into the refund's invoice before crediting it. */
		anticipate?: boolean;
	},
) {
	return mutateCreditBook(context.userId, context.cardId, book => {
		const purchaseId = resolveBookPurchase(book, context.purchaseId).id;
		const { anticipate, debtSplitRule, ...refund } = input;
		const created = anticipate
			? addAnticipatedBookRefund(book, purchaseId, refund)
			: addBookRefund(book, purchaseId, refund);
		assertRefundDebtRule(debtSplitRule, created.amountCents, book.card.currency);
		created.debtSplitRule = debtSplitRule ?? null;
		return created;
	});
}
export async function editNormalizedRefund(
	context: RefundMutationContext,
	refundId: string,
	changes: {
		amount?: number;
		creditDate?: string;
		canceledInstallmentNumbers?: number[];
		debtSplitRule?: RefundDebtRule;
	},
) {
	return mutateCreditBook(context.userId, context.cardId, book => {
		const refund = updateBookRefund(
			book,
			resolveBookPurchase(book, context.purchaseId).id,
			refundId,
			changes,
		);
		assertRefundDebtRule(refund.debtSplitRule, refund.amountCents, book.card.currency);
		return refund;
	});
}
export async function deleteNormalizedRefund(context: RefundMutationContext, refundId: string) {
	return mutateCreditBook(context.userId, context.cardId, book =>
		removeBookRefund(book, resolveBookPurchase(book, context.purchaseId).id, refundId),
	);
}
