import { expect, test } from "bun:test";
import {
	addBookRefund,
	type CreditBook,
	creditBookPlan,
	newBookPurchase,
	replayCreditBook,
} from "./credit-book";
import type { RecurrenceDefinition } from "./recurrence";
import { listedRecurrenceStatements, projectRecurrenceCreditBook } from "./recurrence-projection";

const asOf = "2026-10-04";

/** The listing (purchases, balances or payments) exactly as it was before the second replay was skipped for unchanged projections. */
function referenceListedStatements(book: CreditBook, projected: CreditBook) {
	const purchaseStatements = new Set(creditBookPlan(book).installments.map(row => row.statementId));
	const actualStatements = new Map(replayCreditBook(book, asOf).statements.map(row => [row.id, row]));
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
	return replayCreditBook(projected, asOf)
		.statements.filter(row => purchaseStatements.has(row.id) || outstandingStatements.has(row.id))
		.map(row => ({
			...row,
			actualInvoiceAmount: actualStatements.get(row.id)?.invoiceAmount ?? 0,
		}));
}

function random(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 2 ** 32;
	};
}

const pad = (value: number) => String(value).padStart(2, "0");
const day = (next: () => number, from: number, span: number) => {
	const date = new Date(Date.UTC(from, 0, 1 + Math.floor(next() * span)));
	return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
};

function recurrenceFor(movement: "CARD_PAYMENT" | "CARD_PURCHASE", index: number, next: () => number) {
	return {
		amount: 10 + Math.floor(next() * 90),
		createdAt: "",
		creditCardId: "card",
		dayOfMonth: 1 + Math.floor(next() * 28),
		destinationFinancialAccountId: null,
		id: `recurrence-${index}`,
		installments: movement === "CARD_PURCHASE" ? 1 + Math.floor(next() * 3) : undefined,
		interval: 1,
		isActive: true,
		materializedThrough: "2026-09-30",
		movement,
		name: `Recurring ${index}`,
		originFinancialAccountId: movement === "CARD_PAYMENT" ? "account" : null,
		startDate: "2026-10-01",
		unit: "MONTH",
		updatedAt: "",
		userId: "owner",
	} as RecurrenceDefinition;
}

let refundedBooks = 0;
function randomBook(next: () => number) {
	const book: CreditBook = {
		card: {
			dueDay: 1 + Math.floor(next() * 28),
			id: "card",
			ignoreStatementsBefore: next() < 0.3 ? day(next, 2026, 120) : null,
			institutionId: "bank",
			statementDay: 1 + Math.floor(next() * 28),
			userId: "owner",
			workingDueDate: next() < 0.3,
		},
		charges: [],
		installments: [],
		payments: [],
		purchases: [],
		refunds: [],
		statements: [],
	};
	const purchases = 1 + Math.floor(next() * 12);
	for (let index = 0; index < purchases; index++)
		newBookPurchase(
			book,
			{
				description: `Purchase ${index}`,
				id: `purchase-${index}`,
				installments: 1 + Math.floor(next() * 12),
				purchaseDate: day(next, 2026, 280),
				totalAmount: 20 + Math.floor(next() * 900),
			},
			"2026-01-01T00:00:00.000Z",
		);
	for (const purchase of book.purchases)
		if (next() < 0.35)
			try {
				addBookRefund(book, purchase.id, {
					amount: next() < 0.5 ? undefined : 5 + Math.floor(next() * 20),
					creditDate: day(next, 2026, 280),
					policy: next() < 0.5 ? "KEEP_INSTALLMENTS" : "CANCEL_FUTURE_INSTALLMENTS",
				});
			} catch {
				// Some random refunds are legitimately invalid for the purchase.
			}
	if (book.refunds.length) refundedBooks++;
	for (let index = 0, count = Math.floor(next() * 6); index < count; index++)
		book.payments.push({
			amount: 10 + Math.floor(next() * 400),
			date: day(next, 2026, 300),
			id: `payment-${index}`,
		});
	for (const statement of book.statements) {
		if (next() < 0.15) statement.manualTotalAmount = Math.floor(next() * 500);
		if (next() < 0.2)
			book.charges.push({
				amountCents: 100 + Math.floor(next() * 5000),
				chargeDate: statement.statementDate,
				description: "Fee",
				externalId: null,
				id: `charge-${statement.id}`,
				isSettled: next() < 0.2,
				settledByPurchaseId: null,
				statementId: statement.id,
				time: null,
			});
	}
	return book;
}

test("skipping the second replay yields the same listing for randomized books, with and without forecasts", () => {
	let reused = 0;
	let replayed = 0;
	for (let seed = 1; seed <= 120; seed++) {
		const next = random(seed);
		const book = randomBook(next);
		const recurrences = Array.from({ length: Math.floor(next() * 4) }, (_, index) =>
			recurrenceFor(next() < 0.5 ? "CARD_PAYMENT" : "CARD_PURCHASE", index, next),
		);
		const projected = projectRecurrenceCreditBook(book, recurrences, "2026-10-05", "2027-03-31");
		const unchanged =
			projected.purchases.length === book.purchases.length &&
			projected.payments.length === book.payments.length;
		if (unchanged) reused++;
		else replayed++;
		expect(JSON.stringify(listedRecurrenceStatements(book, projected, asOf))).toBe(
			JSON.stringify(referenceListedStatements(book, projected)),
		);
	}
	expect(refundedBooks).toBeGreaterThan(10);
	expect(reused).toBeGreaterThan(10);
	expect(replayed).toBeGreaterThan(10);
}, 120_000);

test("lists an empty statement that received a payment, so the carried credit has a visible origin", () => {
	const book: CreditBook = {
		card: {
			dueDay: 25,
			id: "card",
			ignoreStatementsBefore: null,
			institutionId: "bank",
			statementDay: 18,
			userId: "owner",
			workingDueDate: false,
		},
		charges: [],
		installments: [],
		payments: [{ amount: 84.61, date: "2025-03-20", id: "payment" }],
		purchases: [],
		refunds: [],
		statements: [
			{
				dueDate: "2025-03-25",
				id: "empty",
				isPaid: true,
				paidAmount: 0,
				statementDate: "2025-03-18",
				totalAmount: 0,
			},
			{
				dueDate: "2025-04-25",
				id: "next",
				isPaid: true,
				paidAmount: 0,
				statementDate: "2025-04-18",
				totalAmount: 0,
			},
		],
	} as unknown as CreditBook;
	expect(listedRecurrenceStatements(book, book, asOf).map(row => row.id)).toEqual(["empty", "next"]);
});
