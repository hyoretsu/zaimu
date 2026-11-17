import { replayCreditBook } from "@zaimu/finance/credit-book";
import { paymentStatement } from "@zaimu/finance/credit-card";
import { listedRecurrenceStatements } from "@zaimu/finance/recurrence-projection";
import { cardPaymentAmount } from "@zaimu/finance/transaction-money";
import { ownView, type ViewContext } from "~/modules/auth/view-context";
import {
	projectRecurringCreditBook,
	readRecurrenceProjectionInputs,
} from "~/modules/recurring/application/project-credit-book";
import { accessSql } from "~/modules/sharing/application/shared-scope";
import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";
import { resolveCardOwner, resolveVisibleCard } from "./card-visibility";
import { loadCreditBook, presentCreditBook } from "./normalized-credit-book";
import { decodeStatementCursor, encodeStatementCursor, statementFilterKey } from "./statement-cursor";

/**
 * Statement values (carried balance, payment matching by due date, listing visibility) come from
 * replaying the whole card chain: each statement's carry depends on every earlier one and payments
 * match by due date across all of them. Reads therefore start from the complete book, but they do not
 * need a transaction (READ COMMITTED gives every statement its own snapshot anyway, so BEGIN/COMMIT only
 * added round trips) nor the deletion tombstones, which only matter when a book is saved.
 *
 * The shared loader keeps the row mapping. Its queries are answered here: installment plans and
 * occurrences are looked up through their primary keys from the card's purchase ids, instead of the join
 * that made PostgreSQL scan these two tables for every card of every user. Row sets are identical.
 */
const cardPurchaseIds = `ARRAY(SELECT p."id" FROM "CreditPurchaseRecord" p WHERE p."creditCardId" = $1)`;
const replacements: [fragment: string, sql: string][] = [
	[
		'FROM "CreditInstallmentPlan" plan',
		`SELECT plan.* FROM "CreditInstallmentPlan" plan WHERE plan."purchaseId" = ANY(${cardPurchaseIds}) ORDER BY plan."number"`,
	],
	[
		'FROM "CreditInstallmentRecord" i',
		`SELECT i.* FROM "CreditInstallmentRecord" i WHERE i."purchaseId" = ANY(${cardPurchaseIds})`,
	],
];
const readBook = (userId: string, cardId: string) =>
	loadCreditBook(
		async (text, values) => {
			if (text.includes('FROM "CreditBookTombstone"')) return [];
			const replacement = replacements.find(([fragment]) => text.includes(fragment));
			return (await queryRaw(replacement ? replacement[1] : text, values)) as never[];
		},
		userId,
		cardId,
		false,
		false,
	);

/** The book and the recurrence reads depend only on the owner and card, so they overlap. */
export async function readProjectedStatementBook(
	userId: string,
	cardId: string,
	view: ViewContext = ownView(userId),
) {
	const owner = await resolveCardOwner(view, cardId);
	const [book, inputs] = await Promise.all([
		readBook(owner, cardId),
		readRecurrenceProjectionInputs(owner, cardId),
	]);
	return { book, projected: await projectRecurringCreditBook(book, undefined, inputs) };
}

export interface StatementPageQuery {
	cursor?: string;
	isPaid?: boolean;
	limit?: number;
}

export async function readStatementPage(
	userId: string,
	cardId: string,
	query: StatementPageQuery,
	view: ViewContext = ownView(userId),
) {
	const { book: existingBook, projected: book } = await readProjectedStatementBook(userId, cardId, view);
	const cursor = query.cursor ? decodeStatementCursor(query.cursor, query.isPaid) : null;
	const rows = listedRecurrenceStatements(existingBook, book)
		.filter(s => query.isPaid === undefined || s.isPaid === query.isPaid)
		.toSorted((a, b) => b.statementDate.localeCompare(a.statementDate) || b.id.localeCompare(a.id))
		.filter(
			s =>
				!cursor ||
				s.statementDate < cursor.statementDate.slice(0, 10) ||
				(s.statementDate === cursor.statementDate.slice(0, 10) && s.id < cursor.id),
		);
	const limit = query.limit ?? 24;
	const items = rows.slice(0, limit);
	const last = items.at(-1);
	const hasMore = rows.length > limit;
	return {
		hasMore,
		items,
		nextCursor:
			hasMore && last
				? encodeStatementCursor({
						filter: statementFilterKey(query.isPaid),
						id: last.id,
						statementDate: last.statementDate,
					})
				: null,
	};
}

export async function readStatementDetail(
	userId: string,
	cardId: string,
	statementId: string,
	view: ViewContext = ownView(userId),
) {
	const { projected: book } = await readProjectedStatementBook(userId, cardId, view);
	const statements = replayCreditBook(book).statements;
	const statement = statements.find(s => s.id === statementId);
	if (!statement) throw new HttpException("Fatura não encontrada", 404);
	const paymentIds = book.payments
		.filter(payment => paymentStatement(statements, new Date(payment.date))?.id === statement.id)
		.map(payment => payment.id);
	const paymentRows = paymentIds.length
		? await queryRaw<{
				id: string;
				amount: number;
				date: Date;
				time: string | null;
				description: string | null;
				bookingCurrency: string | null;
				conversionSource: string | null;
				paymentAmount: number | null;
			}>(
				`SELECT "id","amount","date","time","description","bookingCurrency","conversionSource","paymentAmount" FROM "Transaction" WHERE "paymentCreditCardId"=$1 AND "userId"=$2 AND "id"=ANY($3::varchar[])`,
				[cardId, book.card.userId, paymentIds],
			)
		: [];
	return {
		...statement,
		payments: paymentRows
			.filter(p => paymentStatement(statements, p.date)?.id === statement.id)
			.map(p => ({
				...p,
				amount: Number(p.amount),
				// Show the payment in the card's currency, as the statement counts it.
				destinationAmount: String(cardPaymentAmount(p, book.card.currency)),
				destinationCurrency: book.card.currency ?? "BRL",
				paymentCreditCardId: cardId,
				type: "EXPENSE",
			})),
		purchases: await withPurchaseAccess(
			await presentCreditBook(book, statement.id),
			book.card,
			userId,
			view,
		),
		totalAmount: Number(statement.totalAmount) + statement.chargesAmount,
	};
}

/** Adds `ownerId` and the viewer's `access` to presented credit entries (purchases, refunds and charges). */
async function withPurchaseAccess<T extends { purchaseId: string | null }>(
	entries: T[],
	card: { id: string; userId: string },
	actorId: string,
	view: ViewContext,
) {
	const ownerId = card.userId;
	const ids = [...new Set(entries.flatMap(entry => (entry.purchaseId ? [entry.purchaseId] : [])))];
	const rows = ids.length
		? await queryRaw<{ access: "EDIT" | "OWNER" | "VIEW"; id: string }>(
				`SELECT p."id", ${accessSql("p", "CreditPurchaseRecord", { actor: "$1" })} AS "access" FROM "CreditPurchaseRecord" p WHERE p."id"=ANY($2::varchar[])`,
				[actorId, ids],
			)
		: [];
	const byId = new Map(rows.map(row => [row.id, row.access]));
	const cardAccess = ownerId === actorId ? "OWNER" : (await resolveVisibleCard(view, card.id)).access;
	return entries.map(entry => ({
		...entry,
		access: (entry.purchaseId ? byId.get(entry.purchaseId) : undefined) ?? cardAccess,
		ownerId,
	}));
}
