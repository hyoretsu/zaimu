import { type CreditBook, creditBookPlan, newBookPurchase, replayCreditBook } from "./credit-book";
import { roundMoney } from "./money";
import {
	processedRecurrencePeriods,
	recurrenceDates,
	type RecurrenceDefinition,
	recurrenceNeedsConfiguration,
	recurrencePeriodStart,
} from "./recurrence";
export type RecurrenceMoneyConverter = (amount: number, from: string, to: string, date: string) => number;

/** Only unmaterialized occurrences inside the requested projection need conversion. */
export function pendingRecurrenceDates(
	recurrence: RecurrenceDefinition,
	from: string,
	through: string,
	processed: ReadonlySet<string> = new Set(),
) {
	if (!recurrence.isActive || recurrenceNeedsConfiguration(recurrence)) return [];
	const periods = processedRecurrencePeriods(recurrence, processed);
	return recurrenceDates(recurrence, from, through).filter(
		date => !periods.has(recurrencePeriodStart(recurrence.unit, date)),
	);
}

/** Ephemeral copy only: forecasts never write purchases, rewards or debt events. */
export function projectRecurrenceCreditBook(
	book: CreditBook,
	recurrences: RecurrenceDefinition[],
	from: string,
	through: string,
	occurrences: Array<{ recurrenceId: string; date: string }> = [],
	convert?: RecurrenceMoneyConverter,
) {
	const projected: CreditBook = {
		...book,
		card: { ...book.card },
		charges: [...book.charges],
		installments: [...book.installments],
		payments: [...book.payments],
		purchases: [...book.purchases],
		refunds: [...book.refunds],
		statements: [...book.statements],
	};
	const processed = new Set(occurrences.map(row => `${row.recurrenceId}:${row.date}`));
	for (const recurrence of recurrences) {
		if (
			!recurrence.isActive ||
			recurrenceNeedsConfiguration(recurrence) ||
			recurrence.creditCardId !== book.card.id
		)
			continue;
		for (const date of pendingRecurrenceDates(recurrence, from, through, processed)) {
			const id = `forecast:${recurrence.id}:${date}`;
			const source = recurrence.currency ?? "BRL";
			const target = book.card.currency ?? "BRL";
			if (recurrence.amount && source !== target && !convert)
				throw new RangeError(`Conversão de ${source} para ${target} indisponível em ${date}`);
			const amount = roundMoney(
				!recurrence.amount || source === target
					? recurrence.amount
					: convert!(recurrence.amount, source, target, date),
				target,
			);
			if (!Number.isFinite(amount) || amount < 0) throw new RangeError("Valor projetado inválido");
			if (recurrence.movement === "CARD_PAYMENT") {
				if (!projected.payments.some(payment => payment.id === id))
					projected.payments.push({ amount, date, id });
			} else if (
				recurrence.movement === "CARD_PURCHASE" &&
				!projected.purchases.some(
					purchase =>
						purchase.recurrenceId === recurrence.id &&
						purchase.recurrenceOccurrenceDate != null &&
						recurrencePeriodStart(recurrence.unit, purchase.recurrenceOccurrenceDate) ===
							recurrencePeriodStart(recurrence.unit, date),
				)
			)
				newBookPurchase(
					projected,
					{
						currency: source,
						description: recurrence.name,
						exchangeRate: recurrence.amount ? amount / recurrence.amount : 1,
						id,
						installments: recurrence.installments ?? 1,
						originalAmount: recurrence.amount,
						purchaseDate: date,
						recurrenceId: recurrence.id,
						recurrenceOccurrenceDate: date,
						storeName: recurrence.storeName ?? null,
						totalAmount: amount,
					},
					undefined,
					{ materialize: false },
				);
		}
	}
	return projected;
}

function hasSameEntries(book: CreditBook, projected: CreditBook) {
	return (
		book.charges.length === projected.charges.length &&
		book.installments.length === projected.installments.length &&
		book.payments.length === projected.payments.length &&
		book.purchases.length === projected.purchases.length &&
		book.refunds.length === projected.refunds.length &&
		book.statements.length === projected.statements.length
	);
}

/** Listing visibility comes from existing purchases or payments, never recurring forecasts alone. */
export function listedRecurrenceStatements(book: CreditBook, projected: CreditBook, asOf?: string) {
	const plan = creditBookPlan(book);
	const purchaseStatements = new Set(plan.installments.map(row => row.statementId));
	const actual = replayCreditBook(book, asOf, plan);
	const actualStatements = new Map(actual.statements.map(row => [row.id, row]));
	// Payments belong to the statement, so one that received any stays listed (it explains carried credit).
	const outstandingStatements = new Set(
		[...actualStatements.values()]
			.filter(
				row =>
					row.balanceAmount !== 0 ||
					row.periodPaymentAmount !== 0 ||
					row.scheduledPaymentAmount !== 0,
			)
			.map(row => row.id),
	);
	// Projection only appends to copies of the book arrays, so equal lengths mean no forecast entered
	// the replay and a second identical pass would only repeat the same work.
	const replayed = hasSameEntries(book, projected) ? actual : replayCreditBook(projected, asOf);
	return replayed.statements
		.filter(row => purchaseStatements.has(row.id) || outstandingStatements.has(row.id))
		.map(row => ({
			...row,
			actualInvoiceAmount: actualStatements.get(row.id)?.invoiceAmount ?? 0,
		}));
}
