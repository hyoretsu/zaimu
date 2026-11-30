import { resolveBookInstallment } from "@zaimu/finance/credit-book";
import { recurrencePeriodStart, validateRecurrenceAssociation } from "@zaimu/finance/recurrence";
import type { PostRecurringByIdAssociateBody } from "./api";
import {
	commitLocalRecurrenceChanges,
	getByRecurrenceId,
	localCreditBooks,
	localRecurrenceOccurrences,
	localRecurrences,
	localTransactions,
	mutateLocalCreditBook,
	readLocalCreditBook,
	type StorageOwner,
} from "./localStorage";
import type { RecurrenceOccurrence } from "./recurrence";

export async function associateLocalRecurrence(
	owner: StorageOwner,
	id: string,
	input: PostRecurringByIdAssociateBody,
) {
	const record = await localRecurrences.getById(id, owner);
	if (!record) throw new Error("Recorrência não encontrada.");
	const purchase = input.kind === "PURCHASE";
	const cardId = record.data.creditCardId;
	const expectedBook = purchase && cardId ? await localCreditBooks.getById(cardId, owner) : undefined;
	const book = purchase && cardId ? structuredClone(await readLocalCreditBook(cardId, owner)) : undefined;
	const transaction = purchase ? undefined : await localTransactions.getById(input.recordId, owner);
	const target = purchase
		? book?.purchases.find(
				item =>
					item.id === input.recordId ||
					item.id === resolveBookInstallment(book, input.recordId)?.purchaseId,
			)
		: transaction?.data;
	if (!target) throw new Error("Lançamento não encontrado.");
	validateRecurrenceAssociation(
		record.data,
		{ ...target, creditCardId: purchase ? cardId : undefined, kind: input.kind },
		input.date,
	);
	const occurrenceId = `${id}:${input.date}`;
	const existing = (await getByRecurrenceId<RecurrenceOccurrence>("recurrenceOccurrences", id, owner)).find(
		row =>
			recurrencePeriodStart(record.data.unit, row.data.date) ===
			recurrencePeriodStart(record.data.unit, input.date),
	);
	if (existing) {
		if (
			!existing.data.deletedAt &&
			(purchase ? existing.data.purchaseId : existing.data.transactionId) === target.id
		)
			return;
		throw new Error("Este período já foi processado. Escolha outro período.");
	}
	const linked = { ...target, recurrenceId: id, recurrenceOccurrenceDate: input.date };
	if (book) Object.assign(target, linked);
	await commitLocalRecurrenceChanges(
		owner,
		record,
		record.data,
		[
			{
				date: input.date,
				id: occurrenceId,
				recurrenceId: id,
				...(purchase ? { purchaseId: target.id } : { transactionId: target.id }),
			},
		],
		transaction ? [{ ...transaction.data, recurrenceId: id, recurrenceOccurrenceDate: input.date }] : [],
		book,
		expectedBook,
		transaction ? [transaction] : [],
	);
}

/** Unlinks a record from its recurrence and frees the period (guest mode counterpart of the backend). */
export async function disassociateLocalRecurrence(
	owner: StorageOwner,
	id: string,
	input: { kind: "PURCHASE" | "TRANSACTION"; recordId: string },
) {
	const purchase = input.kind === "PURCHASE";
	const record = await localRecurrences.getById(id, owner);
	if (!record) throw new Error("Recorrência não encontrada.");
	let recordId = input.recordId;
	if (purchase) {
		const cardId = record.data.creditCardId;
		if (!cardId) throw new Error("Lançamento não encontrado.");
		await mutateLocalCreditBook(
			cardId,
			book => {
				const target = book.purchases.find(
					item =>
						item.id === input.recordId ||
						item.id === resolveBookInstallment(book, input.recordId)?.purchaseId,
				);
				if (!target) throw new Error("Lançamento não encontrado.");
				if (target.recurrenceId !== id)
					throw new Error("Lançamento não está associado a esta recorrência.");
				recordId = target.id;
				target.recurrenceId = null;
				target.recurrenceOccurrenceDate = null;
			},
			owner,
		);
	} else {
		const transaction = await localTransactions.getById(input.recordId, owner);
		if (!transaction) throw new Error("Lançamento não encontrado.");
		if (transaction.data.recurrenceId !== id)
			throw new Error("Lançamento não está associado a esta recorrência.");
		await localTransactions.put(
			{ ...transaction.data, recurrenceId: null, recurrenceOccurrenceDate: null },
			transaction.data.id,
			owner,
		);
	}
	const occurrences = await getByRecurrenceId<RecurrenceOccurrence>("recurrenceOccurrences", id, owner);
	for (const row of occurrences)
		if ((purchase ? row.data.purchaseId : row.data.transactionId) === recordId)
			await localRecurrenceOccurrences.delete(row.data.id, owner);
}
