import {
	activeLoanVersion,
	type LoanContractBook,
	loanContractCost,
	loanContractSummary,
} from "@zaimu/finance/loan-contract";
import { roundMoney } from "@zaimu/finance/money";
import {
	createDebtEvent,
	getOwnedDebtPerson,
	resolveDebtPersonConnection,
} from "~/modules/debts/application";
import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";

type LoadLoanBook = (userId: string, id: string) => Promise<LoanContractBook>;

interface LoanDebtRow extends Record<string, unknown> {
	debtEventId: string | null;
	debtPersonId: string | null;
	cashbackCurrency: string | null;
	cashbackSourceAmount: string | null;
	description: string | null;
	lender: string;
}

const selectLoanDebt = (userId: string, loanId: string) =>
	queryRaw<LoanDebtRow>(
		'SELECT "debtEventId","debtPersonId","description","lender","cashbackCurrency","cashbackSourceAmount" FROM "Loan" WHERE "id"=$1 AND "userId"=$2',
		[loanId, userId],
	);

/**
 * Total cost carried by a renegotiated/ported chain: what earlier contracts of the chain actually cost
 * (their settlement is excluded) plus the current contract's cost.
 */
async function loanChainCost(userId: string, book: LoanContractBook, loadLoanBook: LoadLoanBook) {
	let total = loanContractCost(book);
	const seen = new Set([book.loanId]);
	for (let id = book.predecessorLoanId; id && !seen.has(id);) {
		seen.add(id);
		const previous = await loadLoanBook(userId, id).catch(() => null);
		if (!previous) break;
		total += loanContractSummary(previous).totalPaid;
		id = previous.predecessorLoanId;
	}
	return roundMoney(total, activeLoanVersion(book).terms.currency);
}

/** Cashback paid in the contract currency lowers the cost; points or other assets do not. */
const monetaryCashback = (loan: LoanDebtRow, currency: string) =>
	loan.cashbackCurrency === currency ? Number(loan.cashbackSourceAmount ?? 0) : 0;

const eventDescription = (loan: LoanDebtRow) =>
	`Empréstimo ${loan.lender}${loan.description ? ` - ${loan.description}` : ""}`.slice(0, 1000);

/**
 * Keeps the managed debt event of a linked loan equal to the contract cost. Called from every contract
 * save, so payments, advances, payoffs and reversals update the debt without any manual step. Idempotent.
 */
export async function syncLoanDebtEvent(
	userId: string,
	book: LoanContractBook,
	loadLoanBook: LoadLoanBook,
): Promise<void> {
	const [loan] = await selectLoanDebt(userId, book.loanId);
	if (!loan?.debtPersonId) return;
	if (book.successorLoanId) {
		// Renegotiation/portability: the debt follows the live contract, which recomputes it when saved.
		await queryRaw('UPDATE "Loan" SET "debtPersonId"=NULL,"debtEventId"=NULL WHERE "id"=$1', [
			book.loanId,
		]);
		await queryRaw(
			'UPDATE "Loan" SET "debtPersonId"=$1,"debtEventId"=$2,"updatedAt"=now() WHERE "id"=$3 AND "userId"=$4 AND "debtPersonId" IS NULL',
			[loan.debtPersonId, loan.debtEventId, book.successorLoanId, userId],
		);
		return;
	}
	const { terms } = activeLoanVersion(book);
	const amount = roundMoney(
		Math.max(
			0,
			(await loanChainCost(userId, book, loadLoanBook)) - monetaryCashback(loan, terms.currency),
		),
		terms.currency,
	);
	const description = eventDescription(loan);
	if (loan.debtEventId) {
		const connectionId = await resolveDebtPersonConnection(loan.debtPersonId, userId)
			.then(result => result.connectionId ?? null)
			.catch(() => undefined);
		await queryRaw(
			`UPDATE "DebtEvent" SET "amount"=$1,"effect"=$1,"currency"=$2,"description"=$3,"date"=$4,"debtPersonId"=$5,
 "connectionId"=COALESCE($6,"connectionId"),"updatedAt"=now() WHERE "id"=$7`,
			[
				amount,
				terms.currency,
				description,
				terms.startDate,
				loan.debtPersonId,
				connectionId ?? null,
				loan.debtEventId,
			],
		);
		return;
	}
	if (amount <= 0) return;
	const event = await createDebtEvent({
		amount,
		createdByUserId: userId,
		currency: terms.currency,
		date: terms.startDate,
		debtPersonId: loan.debtPersonId,
		description,
		effect: amount,
		kind: "LOAN",
	});
	await queryRaw('UPDATE "Loan" SET "debtEventId"=$1 WHERE "id"=$2 AND "userId"=$3', [
		event.id,
		book.loanId,
		userId,
	]);
}

/** Links (or unlinks, with `null`) a loan to the person who owes its cost. Payments from the person stay. */
export async function setLoanDebtPerson(
	userId: string,
	book: LoanContractBook,
	debtPersonId: string | null,
	loadLoanBook: LoadLoanBook,
) {
	const loanId = book.loanId;
	if (book.successorLoanId) throw new HttpException("Vincule a dívida ao contrato vigente", 400);
	const [loan] = await selectLoanDebt(userId, loanId);
	if (!loan) throw new HttpException("Empréstimo não encontrado", 404);
	if (debtPersonId) await getOwnedDebtPerson(debtPersonId, userId);
	if (loan.debtPersonId === debtPersonId) return;
	if (loan.debtEventId)
		await queryRaw('DELETE FROM "DebtEvent" WHERE "id"=$1 AND "createdByUserId"=$2', [
			loan.debtEventId,
			userId,
		]);
	await queryRaw(
		'UPDATE "Loan" SET "debtPersonId"=$1,"debtEventId"=NULL,"updatedAt"=now() WHERE "id"=$2 AND "userId"=$3',
		[debtPersonId, loanId, userId],
	);
	await syncLoanDebtEvent(userId, book, loadLoanBook);
}
