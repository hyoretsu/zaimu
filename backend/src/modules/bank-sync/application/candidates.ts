import { matchesExistingCreditPurchase } from "~/modules/credit-card-imports/domain/credit-card-import-reconciliation";
import { queryRaw } from "~/shared/infra/sql";
import {
	bankDate,
	bankTime,
	compatibleTimes,
	exactMatch,
	type NormalizedRecord,
	recurrenceOccurrenceMatch,
} from "../domain/normalize";
import type { RecordContext } from "./record-context";
export interface Binding extends Record<string, unknown> {
	id: string;
	connectionId: string;
	remoteAccountId: string;
	financialAccountId: string | null;
	creditCardId: string | null;
	paused: boolean;
	syncedThrough: Date | null;
}
export interface Candidate {
	id: string;
	source: "LOCAL" | "REVIEW";
	importId: string | null;
	exact: boolean;
	/** Safe to link without review: exact, or the single same-day, same-value entry of this account or card. */
	auto: boolean;
	/** Created by a recurrence and not yet confirmed by the bank: the bank values replace the generated ones. */
	recurrence: boolean;
	amount: number;
	raw: Record<string, unknown>;
}
const NO_CONTEXT: RecordContext = { claimed: new Set(), twins: [] };
export async function findCandidates(
	userId: string,
	binding: Binding,
	remote: NormalizedRecord,
	options: { context?: RecordContext; recordId?: string } = {},
): Promise<Candidate[]> {
	const card = Boolean(binding.creditCardId);
	const { claimed, twins } = options.context ?? NO_CONTEXT;
	// An entry already bound to an identical sibling of this fetch is another real transaction, never this one.
	const twinClaims =
		!card && twins.length
			? await queryRaw<{ localId: string | null; reviewItemId: string | null }>(
					`SELECT "localId", "reviewItemId" FROM "BankSyncRecord" WHERE "userId"=$1 AND "remoteAccountId"=$2 AND "identity"=ANY($3::text[]) AND "state" IN ('APPLIED','REVIEW')`,
					[userId, binding.remoteAccountId, twins],
				)
			: [];
	const taken = new Set([
		...claimed,
		...twinClaims.flatMap(claim =>
			[claim.localId, claim.reviewItemId].filter((id): id is string => !!id),
		),
	]);
	const rows =
		remote.operation === "YIELD"
			? []
			: await queryRaw<Record<string, unknown>>(
					card && remote.operation === "CHARGE"
						? `SELECT ch.*, ch."chargeDate" AS "date", ch."amount" AS "installmentAmount", ch."amount" AS "totalAmount", 1 AS "installments", 1 AS "currentInstallment", true AS "hasImportedAmount", 'LOCAL' AS "source", NULL::text AS "importId" FROM "CreditStatementCharge" ch JOIN "CreditCardStatement" s ON s."id"=ch."statementId" JOIN "CreditCard" c ON c."id"=s."creditCardId" JOIN "FinancialAccount" a ON a."id"=c."financialAccountId" WHERE a."userId"=$1 AND c."id"=$2`
						: card
							? `SELECT p.*, 'LOCAL' AS "source", NULL::text AS "importId", e."amount" AS "installmentAmount", e."hasImportedAmount", e."number" AS "currentInstallment", p."totalAmount" AS "totalAmount", (SELECT count(*)::integer FROM "CreditInstallmentPlan" x WHERE x."purchaseId"=p."id") AS "installments", p."purchaseDate" AS "date",
   (SELECT count(*)::integer FROM "BankSyncRecord" k WHERE k."localId"=p."id" AND k."state"='APPLIED' AND k."id"<>$4 AND (k."snapshot"->>'installmentNumber')::integer=$3) AS "boundRecords"
   FROM "CreditPurchaseRecord" p LEFT JOIN "CreditInstallmentPlan" e ON e."purchaseId"=p."id" AND e."number"=$3
   WHERE p."userId"=$1 AND p."creditCardId"=$2
`
							: `SELECT t.*, 'LOCAL' AS "source", NULL::text AS "importId",
   EXISTS (SELECT 1 FROM "TransactionExternalReference" x WHERE x."transactionId"=t."id" AND x."externalId" LIKE 'banksync:%') AS "bankSynced",
   (SELECT count(*)::integer FROM "BankSyncRecord" k WHERE k."localId"=t."id" AND k."state"='APPLIED' AND k."id"<>$3 AND k."remoteAccountId"=$4) AS "boundRecords",
   (t."recurrenceId" IS NOT NULL OR EXISTS (SELECT 1 FROM "RecurrenceOccurrence" o WHERE o."transactionId"=t."id")
    OR EXISTS (SELECT 1 FROM "RecurrenceOccurrence" o JOIN "Recurrence" r ON r."id"=o."recurrenceId" WHERE r."userId"=t."userId" AND r."movement"='INCOME' AND o."transactionId" IS NULL AND o."date"=t."date" AND r."name"=t."description")) AS "fromRecurrence"
   FROM "Transaction" t WHERE t."userId"=$1 AND (t."originFinancialAccountId"=$2 OR t."destinationFinancialAccountId"=$2)`,
					card
						? remote.operation === "CHARGE"
							? [userId, binding.creditCardId]
							: [userId, binding.creditCardId, remote.installmentNumber, options.recordId ?? ""]
						: [
								userId,
								binding.financialAccountId,
								options.recordId ?? "",
								binding.remoteAccountId,
							],
				);
	const pending = await queryRaw<Record<string, unknown>>(
		card
			? `SELECT i.*, i."purchaseDate" AS "date", 'REVIEW' AS "source", b."id" AS "importId" FROM "CreditCardImportItem" i JOIN "CreditCardImport" b ON b."id"=i."creditCardImportId" WHERE b."userId"=$1 AND b."creditCardId"=$2 AND b."status"='PENDING' AND NOT EXISTS (SELECT 1 FROM "BankSyncRecord" x WHERE x."reviewItemId"=i."id" AND x."id"<>$3)`
			: `SELECT i.*, 'REVIEW' AS "source", b."id" AS "importId" FROM "TransactionImportItem" i JOIN "TransactionImport" b ON b."id"=i."transactionImportId" WHERE b."userId"=$1 AND b."financialAccountId"=$2 AND b."status"='PENDING' AND NOT i."isReconciled" AND NOT EXISTS (SELECT 1 FROM "BankSyncRecord" x WHERE x."reviewItemId"=i."id" AND x."id"<>$3)`,
		[userId, card ? binding.creditCardId : binding.financialAccountId, options.recordId ?? ""],
	);
	const candidates: Candidate[] = [];
	for (const raw of [...rows, ...pending]) {
		if (taken.has(String(raw.id))) continue;
		// One bank transaction is one entry. Another record of the same remote account already holds it, so this one
		// is a different transaction (a transfer is still seen once from each of its two accounts, and a reconnection
		// brings a new remote account that may adopt the entries of the old one).
		if (!card && raw.source === "LOCAL" && Number(raw.boundRecords) > 0) continue;
		if (!card && (raw.type === "YIELD") !== (remote.operation === "YIELD")) continue;
		if (
			card &&
			raw.source === "REVIEW" &&
			Boolean(raw.isStatementCharge) !== (remote.operation === "CHARGE")
		)
			continue;
		const date = bankDate(raw.date instanceof Date ? raw.date.toISOString() : String(raw.date));
		// A transfer is an outflow on its origin account and an inflow on its destination, so the side is the sign.
		const transfer = !card && raw.type === "TRANSFER" && !raw.paymentCreditCardId;
		const outflow =
			raw.type === "EXPENSE" ||
			(transfer && raw.originFinancialAccountId === binding.financialAccountId);
		const amount = card ? Number(raw.installmentAmount) : (outflow ? -1 : 1) * Number(raw.amount);
		const candidate: NormalizedRecord = {
			...remote,
			amount,
			currency: String(raw.bookingCurrency ?? raw.currency ?? remote.currency),
			date,
			description: String(raw.description ?? ""),
			installmentNumber: card ? Number(raw.currentInstallment ?? remote.installmentNumber) : 1,
			installments: card ? Number(raw.installments) : 1,
			time: bankTime(raw.time ? String(raw.time).slice(0, 8) : undefined),
		};
		const exact =
			exactMatch(remote, candidate) &&
			(!card || remote.totalAmount === Number(raw.totalAmount)) &&
			(card || raw.type !== "TRANSFER") &&
			(card ||
				(remote.operation === "PAYMENT"
					? Boolean(raw.paymentCreditCardId)
					: !raw.paymentCreditCardId));
		const suggested = card
			? matchesExistingCreditPurchase(
					{
						description: remote.description,
						installmentAmount: remote.amount,
						installments: remote.installments,
						purchaseDate: remote.date,
						storeName: null,
						totalAmount: remote.totalAmount ?? 0,
					},
					{
						description: candidate.description,
						existingInstallments: candidate.installmentNumber,
						installmentAmount: Number(raw.installmentAmount),
						installments: candidate.installments,
						purchaseDate: date,
						storeName: null,
						totalAmount: Number(raw.totalAmount),
					},
				)
			: date === remote.date &&
				Math.abs(amount) === Math.abs(remote.amount) &&
				// Purchases hours apart are different purchases, not an approximation to review.
				compatibleTimes(remote.time, candidate.time, 2 * 3600);
		const plain = !card && (raw.type === "EXPENSE" || raw.type === "INCOME") && !raw.paymentCreditCardId;
		// The same value, date and side on this account is the same movement, even when the entry is a transfer.
		const sameShape =
			(plain || transfer) &&
			remote.operation === "TRANSACTION" &&
			date === remote.date &&
			amount === remote.amount &&
			compatibleTimes(remote.time, candidate.time);
		const recurrence =
			plain &&
			remote.operation === "TRANSACTION" &&
			raw.source === "LOCAL" &&
			raw.fromRecurrence === true &&
			raw.bankSynced !== true &&
			recurrenceOccurrenceMatch(remote, { amount, date, description: candidate.description });
		// A card purchase of the same day, plan and value that no other bank record holds is the same purchase,
		// whatever the bank calls it; the caller only links it when it is the single candidate.
		const sameCardPurchase =
			card &&
			suggested &&
			raw.source === "LOCAL" &&
			remote.operation !== "CHARGE" &&
			Number(raw.boundRecords) === 0;
		if (exact || suggested || recurrence)
			candidates.push({
				amount,
				auto: exact || sameShape || recurrence || sameCardPurchase,
				exact,
				id: String(raw.id),
				importId: raw.importId ? String(raw.importId) : null,
				raw,
				recurrence: recurrence && !exact && !sameShape,
				source: raw.source as Candidate["source"],
			});
	}
	return candidates;
}
