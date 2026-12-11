import type { CardCalendar } from "@zaimu/finance/credit-card";
import { purchaseStatementDates } from "@zaimu/finance/credit-purchase";
import { accountCardRules } from "~/modules/accounts/application/institution-card-rules";
import { queryRaw } from "~/shared/infra/sql";
import type { NormalizedRecord } from "../domain/normalize";

/** The card's own closing and due rules, used to pre-allocate purchases the bank has not billed yet. */
export async function loadCardCalendar(creditCardId: string): Promise<CardCalendar | null> {
	const [card] = await queryRaw<{
		calendarHistory: CardCalendar["calendarHistory"];
		dueDay: number;
		financialAccountId: string;
		inclusive: boolean;
		statementDay: number;
	}>(
		`SELECT c."statementDay", c."dueDay", c."calendarHistory", c."financialAccountId", COALESCE(i."creditStatementClosingInclusive", false) AS "inclusive" FROM "CreditCard" c JOIN "FinancialAccount" a ON a."id"=c."financialAccountId" LEFT JOIN "FinancialInstitution" i ON i."id"=a."institutionId" WHERE c."id"=$1`,
		[creditCardId],
	);
	if (!card) return null;
	return {
		calendarHistory: card.calendarHistory,
		dueDay: card.dueDay,
		statementClosingInclusive: card.inclusive,
		statementDay: card.statementDay,
		workingDueDate: (await accountCardRules(card.financialAccountId)).workingDueDate,
	};
}

/** A purchase with no bill yet belongs to the statement the card rules put it in; the bank's bill corrects it later. */
export function withCardCalendar(remote: NormalizedRecord, card: CardCalendar | null): NormalizedRecord {
	if (!card || remote.operation === "PAYMENT" || !remote.incomplete.includes("calendar")) return remote;
	try {
		const dates = purchaseStatementDates(card, remote.date);
		return {
			...remote,
			dueDate: dates.dueDate,
			incomplete: remote.incomplete.filter(item => item !== "calendar"),
			statementDate: dates.statementDate,
		};
	} catch {
		return remote;
	}
}
