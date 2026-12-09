import type { RecurrenceDefinition } from "@zaimu/finance/recurrence";
import { refreshAppliedSnapshots } from "~/modules/bank-sync/application/review-tracking";
import { relatedDescriptions } from "~/modules/bank-sync/domain/normalize";
import { getDebtSplitInput, linkTransactionToDebt } from "~/modules/debts/application";
import { payLinkedLoans } from "~/modules/loans/application/loan-recurrence";
import {
	getTagsByEntity,
	replaceEntityTags,
	tagEntityType,
} from "~/modules/tags/application/tag-assignments";
import { queryRaw } from "~/shared/infra/sql";

const DAYS_BEFORE = 7;
const DAYS_AFTER = 3;

interface SyncedCandidate extends Record<string, unknown> {
	amount: string;
	date: string;
	description: string | null;
	id: string;
}

/**
 * The bank may report an occurrence before the schedule generates it. In that case the bank's record is the
 * occurrence: it is associated to the recurrence instead of generating a second entry. The bank's value, date
 * and description stay untouched. Only a single plausible record is adopted; anything ambiguous still generates.
 * Call while holding the recurrence lock and the reservation of `date`.
 */
export async function adoptSyncedTransaction(
	userId: string,
	recurrence: RecurrenceDefinition,
	date: string,
	tags: string[],
	debtSplit: Awaited<ReturnType<typeof getDebtSplitInput>>,
) {
	if (recurrence.movement !== "EXPENSE" && recurrence.movement !== "INCOME") return null;
	const income = recurrence.movement === "INCOME";
	const accountId = income ? recurrence.destinationFinancialAccountId : recurrence.originFinancialAccountId;
	if (!accountId) return null;
	const candidates = await queryRaw<SyncedCandidate>(
		`SELECT t."id", t."amount"::text AS "amount", t."date"::text AS "date", t."description" FROM "Transaction" t
 WHERE t."userId"=$1 AND t."type"=$2::"TransactionType" AND t."recurrenceId" IS NULL AND t."${income ? "destinationFinancialAccountId" : "originFinancialAccountId"}"=$3
   AND t."date">=$4::date-$5::integer AND t."date"<=$4::date+$6::integer
   AND EXISTS (SELECT 1 FROM "TransactionExternalReference" x WHERE x."transactionId"=t."id" AND x."externalId" LIKE 'banksync:%')
   AND NOT EXISTS (SELECT 1 FROM "RecurrenceOccurrence" o WHERE o."transactionId"=t."id")`,
		[userId, recurrence.movement, accountId, date, DAYS_BEFORE, DAYS_AFTER],
	);
	const plausible = candidates.filter(
		candidate =>
			Number(candidate.amount) === recurrence.amount ||
			(candidate.description !== null && relatedDescriptions(candidate.description, recurrence.name)),
	);
	if (plausible.length !== 1) return null;
	const [adopted] = plausible;
	if (income) {
		// Income occurrences stay standalone records; only the reservation prevents a second one.
		await payLinkedLoans(userId, recurrence.id, accountId, adopted.date, adopted.id, date);
		return adopted.id;
	}
	await queryRaw(
		'UPDATE "RecurrenceOccurrence" SET "transactionId"=$1 WHERE "recurrenceId"=$2 AND "date"=$3',
		[adopted.id, recurrence.id, date],
	);
	await queryRaw(
		'UPDATE "Transaction" SET "recurrenceId"=$1, "recurrenceOccurrenceDate"=$2, "updatedAt"=CURRENT_TIMESTAMP WHERE "id"=$3 AND "userId"=$4',
		[recurrence.id, date, adopted.id, userId],
	);
	if (
		tags.length &&
		!((await getTagsByEntity(tagEntityType.transaction, [adopted.id])).get(adopted.id) ?? []).length
	)
		await replaceEntityTags({
			entityIds: [adopted.id],
			entityType: tagEntityType.transaction,
			tags,
			userId,
		});
	if (debtSplit && !(await getDebtSplitInput({ transactionId: adopted.id })))
		await linkTransactionToDebt({
			amount: Number(adopted.amount),
			date: adopted.date,
			debtSplit,
			description: adopted.description ?? recurrence.name,
			transactionId: adopted.id,
			type: "EXPENSE",
			userId,
		});
	// The association is not a local edit: later bank corrections must still apply on their own.
	await refreshAppliedSnapshots(userId, adopted.id);
	return adopted.id;
}
