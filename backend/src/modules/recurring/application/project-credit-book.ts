import type { CreditBook } from "@zaimu/finance/credit-book";
import { shiftRecurrenceDate } from "@zaimu/finance/recurrence";
import { pendingRecurrenceDates, projectRecurrenceCreditBook } from "@zaimu/finance/recurrence-projection";
import { businessNow } from "@zaimu/finance/time-zone";
import { getCurrencyHistoryEstimate } from "~/modules/financial-history/application/currency-history-estimate";
import { requestHistoryCollection } from "~/modules/financial-history/application/history-collections";
import { userFinancialDate } from "~/shared/application/financial-date";
import { queryRaw } from "~/shared/infra/sql";
import { normalizeRecurrence } from "./recurrences";
/**
 * Reads that depend only on the owner and card, so callers can overlap them with the book read.
 * Occurrences and the owner's calendar only matter when the card has an active recurrence.
 */
export async function readRecurrenceProjectionInputs(userId: string, cardId: string) {
	const rows = await queryRaw(
		'SELECT * FROM "Recurrence" WHERE "userId"=$1 AND "creditCardId"=$2 AND "isActive"=true',
		[userId, cardId],
	);
	if (!rows.length) return { occurrences: [], rows, today: null };
	const [occurrences, today] = await Promise.all([
		queryRaw<{ recurrenceId: string; date: string }>(
			'SELECT occurrence."recurrenceId", occurrence."date"::text AS "date" FROM "RecurrenceOccurrence" occurrence JOIN "Recurrence" schedule ON schedule."id"=occurrence."recurrenceId" WHERE schedule."userId"=$1 AND schedule."creditCardId"=$2',
			[userId, cardId],
		),
		userFinancialDate(userId),
	]);
	return { occurrences, rows, today };
}
export async function projectRecurringCreditBook(
	book: CreditBook,
	through = `${businessNow().getFullYear() + 2}-12-31`,
	inputs?: Awaited<ReturnType<typeof readRecurrenceProjectionInputs>>,
) {
	const { occurrences, rows, today } =
		inputs ?? (await readRecurrenceProjectionInputs(book.card.userId, book.card.id));
	// Without an active recurrence the projection is an unchanged copy of the book.
	if (today === null) return projectRecurrenceCreditBook(book, [], "", through);
	const recurrences = rows.map(normalizeRecurrence);
	const target = book.card.currency ?? "BRL";
	const from = shiftRecurrenceDate(today, 1);
	const processed = new Set(occurrences.map(row => `${row.recurrenceId}:${row.date}`));
	const demanded = recurrences.filter(
		row => row.amount && pendingRecurrenceDates(row, from, through, processed).length,
	);
	const rates = new Map<string, number>();
	for (const source of new Set(demanded.map(row => row.currency ?? "BRL"))) {
		if (source === target) continue;
		const collection = await requestHistoryCollection("CURRENCY", [source, target], today);
		const estimate = collection ? await getCurrencyHistoryEstimate(collection.id, target) : null;
		const rate = estimate?.estimates.find(row => row.baseCurrency === source)?.rate;
		if (rate != null && rate > 0) rates.set(source, rate);
	}
	return projectRecurrenceCreditBook(
		book,
		recurrences,
		from,
		through,
		occurrences,
		(amount, source, _target, date) => {
			const rate = rates.get(source);
			if (rate == null)
				throw new RangeError(`Estimativa de ${source} para ${target} indisponível em ${date}`);
			return amount * rate;
		},
	);
}
