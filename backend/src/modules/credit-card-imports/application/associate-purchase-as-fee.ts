import {
	bookRefinancingLinks,
	creditBookEntries,
	moneyCents,
	removeBookPurchase,
} from "@zaimu/finance/credit-book";
import { currencyScale } from "@zaimu/finance/money";
import {
	mutateCreditBook,
	resolveBookPurchase,
} from "~/modules/creditCards/application/normalized-credit-book";
import { HttpException } from "~/shared/errors";
import { rememberImportIdentity } from "./import-identities";

const MAX_FEES = 20;

/**
 * A purchase that already exists (e.g. an "IOF" synced by the bank) becomes a fee of another purchase of the same statement:
 * its value moves into the target's fees and the purchase disappears.
 *
 * Every identity of the removed purchase follows the target, so a later import or bank pass recognises it instead of
 * creating the purchase again: the purchase's own external id and the identities it had already absorbed are kept in
 * `CreditPurchaseImportIdentity`, and the bank records bound to it are marked `DISCARDED`, which the sync never reprocesses.
 */
export async function associatePurchaseAsFee(
	userId: string,
	cardId: string,
	feePurchaseId: string,
	targetPurchaseId: string,
	reviewed?: { name?: string },
) {
	await mutateCreditBook(userId, cardId, async (book, query) => {
		const fee = resolveBookPurchase(book, feePurchaseId);
		const target = resolveBookPurchase(book, targetPurchaseId);
		const entries = creditBookEntries(book);
		const links = bookRefinancingLinks(book);
		const feeRow = entries.find(
			row => row.purchaseId === fee.id && !row.isRefund && !row.isStatementCharge,
		);
		const targetRow = entries.find(
			row =>
				row.purchaseId === target.id &&
				row.statementId === feeRow?.statementId &&
				!row.isRefund &&
				!row.isStatementCharge &&
				!row.isSettled,
		);
		if (
			fee.id === target.id ||
			!feeRow ||
			!targetRow ||
			feeRow.isSettled ||
			fee.installmentAmountsCents.length !== 1 ||
			(fee.fees?.length ?? 0) > 0 ||
			fee.debtSplitRule ||
			(fee.currency ?? book.card.currency) !== book.card.currency ||
			book.refunds.some(refund => refund.purchaseId === fee.id && !refund.deletedAt) ||
			links.get(fee.id)?.refinancedFromPurchaseId ||
			links.get(fee.id)?.refinancingPurchaseIds.length ||
			(target.fees?.length ?? 0) >= MAX_FEES
		)
			throw new HttpException(
				"Selecione uma compra da mesma fatura para receber a taxa; a taxa deve ser à vista e sem estornos",
				400,
			);
		const cents = fee.installmentAmountsCents[0]!;
		const amount = cents / currencyScale(book.card.currency);
		const name = (reviewed?.name ?? fee.description).trim().slice(0, 100);
		if (!name || cents <= 0) throw new HttpException("Informe uma taxa válida", 400);
		const added = moneyCents(amount, 1, book.card.currency);

		const amounts = [...target.installmentAmountsCents];
		amounts[targetRow.currentInstallment - 1]! += added;
		target.originalAmount ??= target.totalAmountCents / currencyScale(book.card.currency);
		target.fees = [...(target.fees ?? []), { amount, name, type: "FIXED" }];
		target.totalAmountCents += added;
		target.installmentAmountsCents = amounts;
		for (const installment of book.installments.filter(
			item => item.purchaseId === target.id && item.number === targetRow.currentInstallment,
		)) {
			installment.amountCents += added;
			installment.hasImportedAmount = true;
		}
		target.updatedAt = new Date().toISOString();

		// Identities first: the fee row is deleted when the book is saved, and its identities must already point at the target.
		await query(
			`UPDATE "CreditPurchaseImportIdentity" SET "purchaseId"=$2, "updatedAt"=CURRENT_TIMESTAMP WHERE "purchaseId"=$1`,
			[fee.id, target.id],
		);
		if (fee.externalId) await rememberImportIdentity(query, fee.externalId, target.id);
		await query(
			`UPDATE "BankSyncRecord" SET "state"='DISCARDED', "localKind"=NULL, "localId"=NULL, "appliedSnapshot"=NULL, "updatedAt"=now() WHERE "userId"=$1 AND "localId"=$2 AND "state"='APPLIED'`,
			[userId, fee.id],
		);
		removeBookPurchase(book, fee.id);
	});
}
