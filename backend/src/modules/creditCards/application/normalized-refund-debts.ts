import {
	type BookPurchase,
	type CreditBook,
	moneyCents,
	refundDebtAmounts,
} from "@zaimu/finance/credit-book";
import { currencyScale } from "@zaimu/finance/money";
import { createDebtEvent } from "~/modules/debts/application";
import { calculateDebtSplit } from "~/modules/debts/domain";
import type { RawQuery } from "./normalized-statement-replay";

/** Refund amount, including canceled installments, reverses the original participant shares. */
export async function syncRefundDebtEvents(query: RawQuery, book: CreditBook, purchase: BookPurchase) {
	const debtUserId = book.debtUserId ?? book.card.userId;
	const scale = currencyScale(book.card.currency);
	let participants: { debtPersonId: string; amount: number }[] = purchase.debtSplitRule
		? calculateDebtSplit(
				purchase.totalAmountCents / currencyScale(book.card.currency),
				purchase.debtSplitRule,
				book.card.currency,
			).participants
		: [];
	if (!purchase.debtSplitRule) {
		const linked = await query<{ debtPersonId: string; amount: number }>(
			`SELECT person."id" AS "debtPersonId",sum(CASE WHEN e."createdByUserId"=$2 THEN e."effect" ELSE -e."effect" END) AS "amount" FROM "DebtPurchaseLink" l JOIN "DebtEvent" e ON e."id"=l."eventId" JOIN "DebtPerson" person ON person."userId"=$2 AND (person."id"=e."debtPersonId" OR (e."connectionId" IS NOT NULL AND person."connectionId"=e."connectionId")) WHERE l."creditPurchaseId"=$1 AND l."userId"=$2 GROUP BY person."id"`,
			[purchase.id, debtUserId],
		);
		participants = linked
			.filter(p => Number(p.amount) > 0)
			.map(p => ({ amount: Number(p.amount), debtPersonId: p.debtPersonId }));
	}
	let refunded = 0;
	for (const refund of book.refunds
		.filter(row => row.purchaseId === purchase.id)
		.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))) {
		// A refund with its own split belongs only to the people it names; the others reverse the
		// purchase shares proportionally. Only the latter consume the cumulative proportional budget.
		const rule = refund.deletedAt ? null : refund.debtSplitRule;
		const cents = new Map<string, number>();
		if (rule) {
			for (const person of calculateDebtSplit(refund.amountCents / scale, rule, book.card.currency)
				.participants)
				cents.set(person.debtPersonId, moneyCents(person.amount, 1, book.card.currency));
		} else if (!refund.deletedAt) {
			refundDebtAmounts(
				purchase.totalAmountCents,
				participants.map(p => moneyCents(p.amount, 1, book.card.currency)),
				refunded,
				refund.amountCents,
			).forEach((amount, index) => cents.set(participants[index]!.debtPersonId, amount));
			refunded += refund.amountCents;
		}
		const links = await query<{ eventId: string; debtPersonId: string; amount: number }>(
			`SELECT l."eventId", e."debtPersonId", e."amount" FROM "DebtPurchaseLink" l JOIN "DebtEvent" e ON e."id" = l."eventId" WHERE l."creditPurchaseId" = $1 AND l."userId" = $2 AND l."isCreator"`,
			[refund.id, debtUserId],
		);
		for (const link of links) {
			const amount = (cents.get(link.debtPersonId) ?? 0) / scale;
			await query(
				`UPDATE "DebtEvent" SET "amount" = $1, "effect" = $2, "date" = $3, "description" = $4, "updatedAt" = CURRENT_TIMESTAMP, "currency" = $6 WHERE "id" = $5`,
				[
					amount || link.amount,
					-amount,
					refund.creditDate,
					`Reembolso - ${purchase.description}`,
					link.eventId,
					book.card.currency ?? "BRL",
				],
			);
		}
		for (const [debtPersonId, personCents] of cents) {
			const amount = personCents / scale;
			if (!amount || links.some(link => link.debtPersonId === debtPersonId)) continue;
			const event = await createDebtEvent({
				amount,
				createdByUserId: debtUserId,
				currency: book.card.currency ?? "BRL",
				date: refund.creditDate,
				debtPersonId,
				description: `Reembolso - ${purchase.description}`,
				effect: -amount,
				kind: "PURCHASE",
			});
			await query(
				`INSERT INTO "DebtPurchaseLink" ("eventId","creditPurchaseId","userId","isCreator") VALUES ($1,$2,$3,true)`,
				[event.id, refund.id, debtUserId],
			);
		}
	}
}
