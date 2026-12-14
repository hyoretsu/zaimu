import { resolveBookInstallment } from "@zaimu/finance/credit-book";
import {
	coveredRecurrenceDates,
	recurrencePeriodStart,
	validateRecurrenceAssociation,
} from "@zaimu/finance/recurrence";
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
	const allRows = await getByRecurrenceId<RecurrenceOccurrence>("recurrenceOccurrences", id, owner);
	// Deleted occurrences only reserve their slot; an explicit coverage releases and re-covers them.
	const rows = input.coverUnit ? allRows.filter(row => !row.data.deletedAt) : allRows;
	const released = allRows.filter(row => !rows.includes(row));
	const periodOf = (date: string) => recurrencePeriodStart(record.data.unit, date);
	// A payment referenced to a coarser period settles every still-open occurrence scheduled inside it.
	const covered = input.coverUnit
		? coveredRecurrenceDates(
				record.data,
				input.coverUnit,
				input.date,
				new Set(rows.map(row => periodOf(row.data.date))),
			)
		: [];
	if (input.coverUnit && !covered.length) {
		const linkedDate = (target as { recurrenceOccurrenceDate?: string }).recurrenceOccurrenceDate;
		if (
			(target as { recurrenceId?: string }).recurrenceId === id &&
			linkedDate &&
			recurrencePeriodStart(input.coverUnit, linkedDate) ===
				recurrencePeriodStart(input.coverUnit, input.date)
		)
			return;
		throw new Error("Todas as ocorrências deste período já foram processadas.");
	}
	const date = covered[0] ?? input.date;
	validateRecurrenceAssociation(
		record.data,
		{ ...target, creditCardId: purchase ? cardId : undefined, kind: input.kind },
		date,
	);
	for (const row of released)
		if (covered.some(day => periodOf(day) === periodOf(row.data.date)))
			await localRecurrenceOccurrences.delete(row.data.id, owner);
	const existing = rows.find(row => periodOf(row.data.date) === periodOf(date));
	if (existing) {
		if (
			!existing.data.deletedAt &&
			(purchase ? existing.data.purchaseId : existing.data.transactionId) === target.id
		)
			return;
		throw new Error("Este período já foi processado. Escolha outro período.");
	}
	const linked = { ...target, recurrenceId: id, recurrenceOccurrenceDate: date };
	if (book) Object.assign(target, linked);
	await commitLocalRecurrenceChanges(
		owner,
		record,
		record.data,
		[date, ...covered.slice(1)].map(occurrenceDate => ({
			date: occurrenceDate,
			id: `${id}:${occurrenceDate}`,
			recurrenceId: id,
			...(purchase ? { purchaseId: target.id } : { transactionId: target.id }),
		})),
		transaction ? [{ ...transaction.data, recurrenceId: id, recurrenceOccurrenceDate: date }] : [],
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
