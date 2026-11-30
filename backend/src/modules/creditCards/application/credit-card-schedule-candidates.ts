import { materializeBookInstallments } from "@zaimu/finance/credit-book";
import { workingDueDateSql } from "~/modules/accounts/application/institution-card-rules";
import { financialDate } from "~/shared/application/financial-date";
import { queryRaw } from "~/shared/infra/sql";
import { loadCreditBook } from "./normalized-credit-book";

type ScheduleCard = Record<string, unknown> & {
	calendarHistory?: import("@zaimu/finance/credit-card").CardCalendarPeriod[] | null;
	id: string;
	userId: string;
	preferredCountry: string | null;
	preferredTimeZone: string | null;
	createdAt: Date;
	dueDay: number;
	statementClosingInclusive: boolean;
	statementDay: number;
	workingDueDate: boolean;
};

export async function loadCreditCardScheduleCandidates(asOf: Date, cardIds?: string[]) {
	if (cardIds && !cardIds.length) return [];
	const cards = await queryRaw<ScheduleCard>(
		`SELECT c."id",a."userId",u."preferredCountry",u."preferredTimeZone",c."createdAt",c."dueDay",c."statementDay", c."calendarHistory",${workingDueDateSql("a")} AS "workingDueDate", COALESCE(i."creditStatementClosingInclusive", false) AS "statementClosingInclusive" FROM "CreditCard" c JOIN "FinancialAccount" a ON a."id"=c."financialAccountId" JOIN "user" u ON u."id"=a."userId" LEFT JOIN "FinancialInstitution" i ON i."id"=a."institutionId" WHERE ($1::varchar[] IS NULL OR c."id"=ANY($1))`,
		[cardIds ?? null],
	);
	if (!cards.length) return [];
	const ids = cards.map(card => card.id);
	const cutoffs = Object.fromEntries(
		cards.map(card => [card.id, financialDate(asOf, card.preferredCountry, card.preferredTimeZone)]),
	);
	// PostgreSQL calendar arithmetic and per-card JSON date cutoffs stay server-side.
	// Installments a refund canceled by explicit number are never materialized, so they are not due.
	const due = await queryRaw<{ creditCardId: string; occurrenceDate: string; purchaseId: string }>(
		`SELECT DISTINCT p."creditCardId",p."id" AS "purchaseId",(p."purchaseDate"+make_interval(months=>plan."number"-1))::date::text AS "occurrenceDate" FROM "CreditPurchaseRecord" p JOIN "CreditInstallmentPlan" plan ON plan."purchaseId"=p."id" LEFT JOIN "CreditInstallmentRecord" item ON item."purchaseId"=p."id" AND item."number"=plan."number" WHERE p."creditCardId"=ANY($1) AND (p."purchaseDate"+make_interval(months=>plan."number"-1))::date <= ($2::jsonb->>p."creditCardId")::date AND item."id" IS NULL AND NOT EXISTS (SELECT 1 FROM "CreditRefundRecord" r WHERE r."purchaseId"=p."id" AND r."deletedAt" IS NULL AND r."canceledInstallmentNumbers"::jsonb @> to_jsonb(plan."number"))`,
		[ids, JSON.stringify(cutoffs)],
	);
	const dueByCard = Map.groupBy(due, row => row.creditCardId);
	const withDue = cards
		.map(card => {
			const through = financialDate(asOf, card.preferredCountry, card.preferredTimeZone);
			const rows = (dueByCard.get(card.id) ?? []).filter(row => row.occurrenceDate <= through);
			return { card: { through, ...card }, purchaseIds: [...new Set(rows.map(row => row.purchaseId))] };
		})
		.filter(item => item.purchaseIds.length);
	const result: ((typeof withDue)[number]["card"] & { dueInstallments: true })[] = [];
	for (let offset = 0; offset < withDue.length; offset += SCHEDULE_CHECK_CONCURRENCY) {
		const batch = withDue.slice(offset, offset + SCHEDULE_CHECK_CONCURRENCY);
		const pending = await Promise.all(
			batch.map(item => hasPendingInstallments(item.card, item.purchaseIds)),
		);
		batch.forEach((item, index) => {
			if (pending[index]) result.push({ ...item.card, dueInstallments: true });
		});
	}
	return result;
}

const SCHEDULE_CHECK_CONCURRENCY = 8;

/**
 * Plan rows without a record are only due when the book would actually materialize them: refunds that
 * cancel future installments by policy depend on statement cycles computed by the finance package. The
 * dry run loads just the due purchases (statements stay complete) and never writes. Any failure keeps the
 * card a candidate so the real mutation reports it exactly as before.
 */
async function hasPendingInstallments(card: ScheduleCard & { through: string }, purchaseIds: string[]) {
	try {
		const book = await loadCreditBook(
			queryRaw,
			card.userId,
			card.id,
			false,
			false,
			card.userId,
			purchaseIds,
		);
		const before = book.installments.length;
		materializeBookInstallments(book, card.through);
		return book.installments.length !== before;
	} catch {
		return true;
	}
}
