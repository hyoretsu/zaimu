import {
	coveredRecurrenceDates,
	isCoarserRecurrenceUnit,
	type RecurrenceAssociationTarget,
	recurrenceDateKey,
	recurrencePeriodStart,
	validateRecurrenceAssociation,
} from "@zaimu/finance/recurrence";
import { payLinkedLoans } from "~/modules/loans/application/loan-recurrence";
import { deleteTransactionsById } from "~/modules/transactions/application/delete-linked-transactions";
import { HttpException } from "~/shared/errors";
import { queryRaw, withRawTransaction } from "~/shared/infra/sql";
import type { AssociateRecurrenceBody, DisassociateRecurrenceBody } from "../infra/elysia/RecurrenceDTO";
import { getRecurrencePeriodOccurrence } from "./recurrence-period-occurrence";
import { getStoredRecurrence } from "./recurrences";

async function getOccurrenceOnDate(recurrenceId: string, date: string) {
	const [occurrence] = await queryRaw<{
		transactionId: string | null;
		purchaseId: string | null;
		deletedAt: unknown;
	}>(
		'SELECT "transactionId", "purchaseId", "deletedAt" FROM "RecurrenceOccurrence" WHERE "recurrenceId"=$1 AND "date"=$2::date',
		[recurrenceId, date],
	);
	return occurrence;
}

/** Reserve the same key as materialization while keeping every existing financial reference. */
export async function associateRecurrence(userId: string, id: string, body: AssociateRecurrenceBody) {
	return withRawTransaction(async query => {
		const recurrence = await getStoredRecurrence(userId, id, true);
		let input = body;
		// A payment referenced to a coarser period settles every still-open occurrence scheduled inside it.
		let coveredDates: string[] = [];
		const absorbedDates: string[] = [];
		if (body.coverUnit) {
			if (!isCoarserRecurrenceUnit(body.coverUnit, recurrence.unit))
				throw new HttpException(
					"O período de referência deve ser maior que a periodicidade da recorrência.",
					400,
				);
			// Finer occurrences scheduled inside the period (already generated or paid) are absorbed by this record.
			const absorbed: string[] = [];
			const settled = new Set<string>();
			for (const date of coveredRecurrenceDates(recurrence, body.coverUnit, body.date)) {
				const existing = await getRecurrencePeriodOccurrence(recurrence, date);
				if (!existing) continue;
				// A deleted occurrence only reserves its slot; the explicit coverage releases and re-covers it.
				if (existing.deletedAt) absorbedDates.push(existing.date);
				else if (existing.transactionId && existing.transactionId !== body.recordId)
					absorbed.push(existing.transactionId);
				else if (existing.purchaseId || existing.transactionId === body.recordId)
					settled.add(recurrencePeriodStart(recurrence.unit, date));
				else absorbedDates.push(existing.date);
			}
			if (absorbed.length) {
				await query(
					'DELETE FROM "RecurrenceOccurrence" WHERE "recurrenceId"=$1 AND "transactionId"=ANY($2::text[])',
					[id, absorbed],
				);
				await deleteTransactionsById(absorbed, userId);
			}
			if (absorbedDates.length)
				await query(
					'DELETE FROM "RecurrenceOccurrence" WHERE "recurrenceId"=$1 AND "date"=ANY($2::date[])',
					[id, absorbedDates],
				);
			coveredDates = coveredRecurrenceDates(recurrence, body.coverUnit, body.date, settled);
			input = { ...body, date: coveredDates[0] ?? body.date };
		}
		const purchase = input.kind === "PURCHASE";
		if (purchase) {
			// Same lock order as recurrence materialization and credit-book writers.
			await query('SELECT "id" FROM "CreditCard" WHERE "id"=$1 FOR UPDATE', [recurrence.creditCardId]);
		}
		const table = purchase ? "CreditPurchaseRecord" : "Transaction";
		const [row] = await query<RecurrenceAssociationTarget>(
			`SELECT *, "recurrenceOccurrenceDate"::text AS "recurrenceOccurrenceDate" FROM "${table}" WHERE ("id"=$1${purchase ? ' OR "id"=(SELECT "purchaseId" FROM "CreditEntryReference" WHERE "id"=$1 AND "refundId" IS NULL AND "chargeId" IS NULL)' : ""}) AND "userId"=$2 FOR UPDATE`,
			[input.recordId, userId],
		);
		if (!row) throw new HttpException("Lançamento não encontrado.", 404);
		if (body.coverUnit && !coveredDates.length) {
			// Replaying the same coverage is a no-op; anything else has no open occurrence left to settle.
			if (
				row.recurrenceId === id &&
				row.recurrenceOccurrenceDate &&
				recurrencePeriodStart(body.coverUnit, row.recurrenceOccurrenceDate) ===
					recurrencePeriodStart(body.coverUnit, body.date)
			)
				return { success: true as const };
			throw new HttpException("Todas as ocorrências deste período já foram processadas.", 409);
		}
		try {
			validateRecurrenceAssociation(recurrence, { ...row, kind: input.kind }, input.date);
		} catch (error) {
			throw new HttpException((error as Error).message, 400);
		}
		// Match the exact date: occurrences from a previous plan (e.g. monthly before switching to yearly) must not block this period.
		const occurrence = await getOccurrenceOnDate(id, input.date);
		// A deleted occurrence only keeps the period reserved against automatic generation; an explicit association revives it.
		const [reserved] = occurrence?.deletedAt
			? await query(
					'UPDATE "RecurrenceOccurrence" SET "deletedAt"=NULL,"transactionId"=$3,"purchaseId"=$4 WHERE "recurrenceId"=$1 AND "date"=$2::date RETURNING "recurrenceId"',
					[id, input.date, purchase ? null : row.id, purchase ? row.id : null],
				)
			: occurrence
				? []
				: await query(
						'INSERT INTO "RecurrenceOccurrence" ("recurrenceId","date","transactionId","purchaseId") VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING "recurrenceId"',
						[id, input.date, purchase ? null : row.id, purchase ? row.id : null],
					);
		if (!reserved) {
			const existing = occurrence ?? (await getOccurrenceOnDate(id, input.date));
			if (
				!existing ||
				existing.deletedAt ||
				(purchase ? existing.purchaseId : existing.transactionId) !== row.id
			)
				throw new HttpException("Este período já foi processado. Escolha outro período.", 409);
			return { success: true as const };
		}
		// Unique occurrence indexes also reject inconsistent legacy links without creating a second record.
		await query(
			`UPDATE "${table}" SET "recurrenceId"=$1,"recurrenceOccurrenceDate"=$2,"updatedAt"=CURRENT_TIMESTAMP WHERE "id"=$3 AND "userId"=$4`,
			[id, recurrenceDateKey(input.date), row.id, userId],
		);
		// Extra covered occurrences share the record; the first one stays its unique identity on the record itself.
		for (const date of coveredDates.slice(1))
			await query(
				'INSERT INTO "RecurrenceOccurrence" ("recurrenceId","date","transactionId","purchaseId") VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
				[id, date, purchase ? null : row.id, purchase ? row.id : null],
			);
		// Informational only: no occurrence is generated for the dates this moves the start across.
		const occurrenceDate = recurrenceDateKey(input.date);
		if (occurrenceDate < recurrence.startDate) {
			await query(
				'INSERT INTO "RecurrenceHistory" ("recurrenceId","field","oldValue","newValue") VALUES ($1,$2,$3,$4)',
				[id, "startDate", recurrence.startDate, occurrenceDate],
			);
			await query(
				'UPDATE "Recurrence" SET "startDate"=$1::date,"updatedAt"=CURRENT_TIMESTAMP WHERE "id"=$2 AND "userId"=$3',
				[occurrenceDate, id, userId],
			);
		}
		await payAssociatedIncome(userId, recurrence, row, input);
		return { success: true as const };
	});
}

/** Unlinks a record from its recurrence and frees the period so it can be generated or associated again. */
export async function disassociateRecurrence(userId: string, id: string, input: DisassociateRecurrenceBody) {
	return withRawTransaction(async query => {
		const recurrence = await getStoredRecurrence(userId, id, true);
		const purchase = input.kind === "PURCHASE";
		if (purchase) {
			await query('SELECT "id" FROM "CreditCard" WHERE "id"=$1 FOR UPDATE', [recurrence.creditCardId]);
		}
		const table = purchase ? "CreditPurchaseRecord" : "Transaction";
		const [row] = await query<{ id: string; recurrenceId: string | null }>(
			`SELECT "id","recurrenceId" FROM "${table}" WHERE ("id"=$1${purchase ? ' OR "id"=(SELECT "purchaseId" FROM "CreditEntryReference" WHERE "id"=$1 AND "refundId" IS NULL AND "chargeId" IS NULL)' : ""}) AND "userId"=$2 FOR UPDATE`,
			[input.recordId, userId],
		);
		if (!row) throw new HttpException("Lançamento não encontrado.", 404);
		if (row.recurrenceId !== id)
			throw new HttpException("Lançamento não está associado a esta recorrência.", 409);
		await query(
			`DELETE FROM "RecurrenceOccurrence" WHERE "recurrenceId"=$1 AND "${purchase ? "purchaseId" : "transactionId"}"=$2`,
			[id, row.id],
		);
		await query(
			`UPDATE "${table}" SET "recurrenceId"=NULL,"recurrenceOccurrenceDate"=NULL,"updatedAt"=CURRENT_TIMESTAMP WHERE "id"=$1 AND "userId"=$2`,
			[row.id, userId],
		);
		return { success: true as const };
	});
}

/** An income associated after the fact still deducts the payroll loans linked to its recurrence. */
async function payAssociatedIncome(
	userId: string,
	recurrence: Awaited<ReturnType<typeof getStoredRecurrence>>,
	row: RecurrenceAssociationTarget & { id: string },
	input: AssociateRecurrenceBody,
) {
	const accountId = row.destinationFinancialAccountId ?? recurrence.destinationFinancialAccountId;
	if (
		input.kind !== "TRANSACTION" ||
		recurrence.movement !== "INCOME" ||
		row.type !== "INCOME" ||
		!accountId
	)
		return;
	await payLinkedLoans(
		userId,
		recurrence.id,
		accountId,
		recurrenceDateKey(String((row as { date?: unknown }).date ?? input.date)),
		row.id,
		input.date,
	);
}
