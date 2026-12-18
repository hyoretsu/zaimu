import { HttpException } from "~/shared/errors";
import { getProvider } from "../infra/providers";
import { connectionById } from "./configuration";

/** How far back the preview reaches and how many entries it returns: enough to recognise the account. */
const PREVIEW_DAYS = 60;
const PREVIEW_LIMIT = 15;

/**
 * Latest transactions the bank reports for one remote account of the user's connection, read straight from the
 * provider and never stored, so the user can tell which account it is before binding it.
 */
export async function previewRemoteTransactions(
	userId: string,
	connectionId: string,
	remoteAccountId: string,
) {
	const connection = await connectionById(userId, connectionId);
	const account = connection.remoteAccounts.find(a => a.id === remoteAccountId);
	if (!account) throw new HttpException("Conta remota não encontrada", 404);
	const since = new Date(Date.now() - PREVIEW_DAYS * 86_400_000).toISOString().slice(0, 10);
	const transactions = [];
	for await (const page of getProvider(connection.provider).transactions(account, { fromDate: since }))
		transactions.push(...page);
	return transactions
		.toSorted((a, b) => b.date.localeCompare(a.date))
		.slice(0, PREVIEW_LIMIT)
		.map(transaction => ({
			amount: transaction.amount,
			currencyCode: transaction.currencyCode ?? account.currencyCode,
			date: transaction.date,
			description: transaction.counterpartyName ?? transaction.description,
			id: transaction.id,
			pending: transaction.pending ?? false,
		}));
}

/** The day of month in a provider date (`YYYY-MM-DD`, optionally followed by a time). */
const dayOf = (date: string | undefined) => {
	const day = Number(date?.slice(8, 10));
	return Number.isInteger(day) && day >= 1 && day <= 31 ? day : null;
};

/** Closing and due day of a card, read from the bank's most recent bill; null when no bill states them. */
export async function previewCardCalendar(userId: string, connectionId: string, remoteAccountId: string) {
	const connection = await connectionById(userId, connectionId);
	const account = connection.remoteAccounts.find(a => a.id === remoteAccountId);
	if (!account) throw new HttpException("Conta remota não encontrada", 404);
	if (account.kind !== "CREDIT") return { dueDay: null, statementDay: null };
	const bills = await getProvider(connection.provider).bills({ id: account.id });
	for (const bill of bills.toSorted((a, b) => b.dueDate.localeCompare(a.dueDate))) {
		const dueDay = dayOf(bill.dueDate);
		const statementDay = dayOf(bill.closingDate);
		if (dueDay && statementDay) return { dueDay, statementDay };
	}
	return { dueDay: null, statementDay: null };
}
