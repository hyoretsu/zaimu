import { recurrenceDates } from "@zaimu/finance/recurrence";
import { resolveAccountAsset } from "~/modules/accounts/application/account-assets";
import { loadLoanBook } from "~/modules/loans/application/loan-contracts";
import { payLoanOnOccurrence } from "~/modules/loans/application/loan-recurrence";
import { userFinancialDate } from "~/shared/application/financial-date";
import { queryRaw } from "~/shared/infra/sql";
import { getStoredRecurrence } from "./recurrences";

/**
 * Posts the payments a loan would already have received from its salary recurrence: one
 * installment per past occurrence since the loan started, bound to the salary transaction of
 * that occurrence when one can be found (explicit association first, then same account/name/amount window).
 */
export async function backfillLinkedLoan(userId: string, loanId: string) {
	const [loan] = await queryRaw<{
		id: string;
		lender: string;
		recurrenceId: string | null;
		startDate: string;
	}>(
		'SELECT "id","lender","recurrenceId","startDate"::text AS "startDate" FROM "Loan" WHERE "id"=$1 AND "userId"=$2',
		[loanId, userId],
	);
	if (!loan?.recurrenceId) return 0;
	const recurrence = await getStoredRecurrence(userId, loan.recurrenceId);
	const accountId = recurrence.destinationFinancialAccountId;
	if (recurrence.movement !== "INCOME" || !accountId) return 0;
	const today = await userFinancialDate(userId);
	const from = [recurrence.startDate, loan.startDate].toSorted().at(-1)!;
	if (from > today) return 0;
	const account = await resolveAccountAsset(accountId, undefined, { fiatOnly: true, userId });
	const claimed = new Set(
		(await loadLoanBook(userId, loanId)).receipts
			.map(receipt => receipt.sourceTransactionId)
			.filter((id): id is string => !!id),
	);
	let paid = 0;
	for (const occurrenceDate of recurrenceDates(recurrence, from, today)) {
		const [associated] = await queryRaw<{ id: string; date: string }>(
			`SELECT t."id",t."date"::text AS "date" FROM "RecurrenceOccurrence" o JOIN "Transaction" t ON t."id"=o."transactionId"
 WHERE o."recurrenceId"=$1 AND o."date"=$2::date AND o."deletedAt" IS NULL AND t."userId"=$3`,
			[recurrence.id, occurrenceDate, userId],
		);
		const [matched] = associated
			? [associated]
			: await queryRaw<{ id: string; date: string }>(
					`SELECT "id","date"::text AS "date" FROM "Transaction"
 WHERE "userId"=$1 AND "type"='INCOME' AND "destinationFinancialAccountId"=$2 AND "description"=$3
 AND "date" BETWEEN $4::date-3 AND $4::date+10 AND NOT ("id"=ANY($5::text[]))
 ORDER BY abs("date"-$4::date),"date" LIMIT 1`,
					[userId, accountId, recurrence.name, occurrenceDate, [...claimed]],
				);
		if (matched) claimed.add(matched.id);
		if (
			await payLoanOnOccurrence({
				account,
				accountId,
				date: matched?.date.slice(0, 10) ?? occurrenceDate,
				loan,
				occurrenceDate,
				recurrenceId: recurrence.id,
				sourceTransactionId: matched?.id ?? null,
				userId,
			})
		)
			paid++;
	}
	return paid;
}
