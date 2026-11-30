import type { LoanContractBook } from "@zaimu/finance/loan-contract";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";
import { loadLoanBook } from "./loan-contracts";

/** Every contract of the renegotiation/portability chain the loan belongs to, loan first. */
async function loanChain(userId: string, loanId: string) {
	const books = new Map<string, LoanContractBook>();
	const pending = [loanId];
	while (pending.length) {
		const id = pending.pop()!;
		if (books.has(id)) continue;
		const book = await loadLoanBook(userId, id, true).catch(error => {
			if (id === loanId) throw error;
			return null;
		});
		if (!book) continue;
		books.set(id, book);
		for (const next of [book.predecessorLoanId, book.successorLoanId]) if (next) pending.push(next);
	}
	return [...books.values()];
}

/**
 * Deletes a loan with its whole renegotiation/portability chain: contract, installments, history,
 * recurrence link and the managed debt event. Payment and credit transactions already posted to
 * accounts are ordinary movements and stay; receipts that debited an account directly stop doing so,
 * so the affected account yields are recalculated.
 */
export async function deleteLoan(userId: string, loanId: string): Promise<{ deleted: string[] }> {
	const chain = await loanChain(userId, loanId);
	if (!chain.length) throw new HttpException("Empréstimo não encontrado", 404);
	const ids = chain.map(book => book.loanId);
	await queryRaw(
		`DELETE FROM "DebtEvent" WHERE "id" IN (SELECT "debtEventId" FROM "Loan" WHERE "id"=ANY($1::text[]) AND "userId"=$2 AND "debtEventId" IS NOT NULL)`,
		[ids, userId],
	);
	await queryRaw('DELETE FROM "Loan" WHERE "id"=ANY($1::text[]) AND "userId"=$2', [ids, userId]);
	for (const book of chain) {
		const startDate = book.versions[0]?.terms.startDate;
		for (const accountId of new Set(
			book.receipts.map(row => row.accountId).filter((id): id is string => !!id),
		))
			await enqueueAccountYieldRecalculation(
				accountId,
				new Date(`${startDate ?? new Date().toISOString().slice(0, 10)}T12:00:00Z`),
				`loan-delete:${book.loanId}`,
			);
	}
	return { deleted: ids };
}
