import { recalculateStatementPayments } from "~/modules/creditCards/application/statement-payments";
import { deleteCreatorDebtEventForTransaction } from "~/modules/debts/application";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import { replaceEntityTags, tagEntityType } from "~/modules/tags/application/tag-assignments";
import { db, executeStatement, queryRows, withTransaction } from "~/shared/infra/sql";

type TransactionLink = "recurrenceId";
interface TransactionRow {
	id: string;
	date: Date | string;
	paymentCreditCardId: string | null;
	originFinancialAccountId: string | null;
	destinationFinancialAccountId: string | null;
}

export async function deleteLinkedTransactions(
	link: TransactionLink,
	linkedEntityId: string,
	userId: string,
) {
	const transactions = await queryRows(
		db.sql.public.Transaction.select(
			"id",
			"amount",
			"date",
			"paymentCreditCardId",
			"originFinancialAccountId",
			"destinationFinancialAccountId",
		)
			.where((fields, functions) =>
				functions.and(
					functions.eq(fields.recurrenceId, linkedEntityId),
					functions.eq(fields.userId, userId),
				),
			)
			.build(),
	);
	return deleteTransactionRows(transactions, userId, "recurrence-deleted");
}

/** Deletes the given transactions with every side effect (debt links, tags, statements, yields). */
export async function deleteTransactionsById(
	ids: readonly string[],
	userId: string,
	reason = "recurrence-absorbed",
) {
	if (!ids.length) return 0;
	const transactions = await queryRows(
		db.sql.public.Transaction.select(
			"id",
			"amount",
			"date",
			"paymentCreditCardId",
			"originFinancialAccountId",
			"destinationFinancialAccountId",
		)
			.where((fields, functions) =>
				functions.and(functions.in(fields.id, [...ids]), functions.eq(fields.userId, userId)),
			)
			.build(),
	);
	return deleteTransactionRows(transactions, userId, reason);
}

async function deleteTransactionRows(
	transactions: readonly TransactionRow[],
	userId: string,
	reason: string,
) {
	if (transactions.length === 0) return 0;

	const transactionIds = transactions.map(transaction => transaction.id);
	await Promise.all(
		transactionIds.map(transactionId => deleteCreatorDebtEventForTransaction(transactionId, userId)),
	);
	await replaceEntityTags({
		entityIds: transactionIds,
		entityType: tagEntityType.transaction,
		tags: [],
		userId,
	});
	await executeStatement(
		db.sql.public.Transaction.delete()
			.where((fields, functions) => functions.in(fields.id, transactionIds))
			.build(),
	);
	const cards = [
		...new Set(transactions.flatMap(row => (row.paymentCreditCardId ? [row.paymentCreditCardId] : []))),
	];
	if (cards.length) await withTransaction(executor => recalculateStatementPayments(executor, cards));
	// One recalculation per account from its earliest affected date covers the later ones.
	const earliestByAccount = new Map<string, Date>();
	for (const row of transactions)
		for (const accountId of [row.originFinancialAccountId, row.destinationFinancialAccountId]) {
			if (!accountId) continue;
			const date = new Date(row.date);
			const current = earliestByAccount.get(accountId);
			if (!current || date < current) earliestByAccount.set(accountId, date);
		}
	// Sequential on purpose: bounds the queue fan-out.
	for (const [accountId, date] of earliestByAccount)
		await enqueueAccountYieldRecalculation(accountId, date, reason);
	return transactionIds.length;
}
