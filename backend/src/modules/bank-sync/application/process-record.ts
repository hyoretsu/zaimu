import { moneyCents, synchronizeImportedStatementDates } from "@zaimu/finance/credit-book";
import { resolveImportFiatCode } from "~/modules/accounts/application/account-assets";
import { materializeImportedPurchase } from "~/modules/credit-card-imports/application/materialize-imported-purchase";
import { mutateCreditBook } from "~/modules/creditCards/application/normalized-credit-book";
import { recalculateStatementPayments } from "~/modules/creditCards/application/statement-payments";
import { creditCardCurrency } from "~/modules/currencies/application/financial-money";
import { getDebtSplitInput, replaceDebtSplit } from "~/modules/debts/application";
import { enqueueAccountYieldRecalculation } from "~/modules/reference-rates/application/reference-rate-jobs";
import { resolveStore } from "~/modules/stores/application/resolve-store";
import { getTagsByEntity, replaceEntityTags } from "~/modules/tags/application/tag-assignments";
import {
	findOrCreateBankSyncCardBatch,
	findOrCreateBankSyncTransactionBatch,
} from "~/modules/transaction-imports/application/import-batches";
import {
	type ImportItemToApprove,
	persistImportItem,
	persistReconciledImportItem,
} from "~/modules/transaction-imports/application/import-service";
import { HttpException } from "~/shared/errors";
import { executeRaw, queryRaw, withTransaction } from "~/shared/infra/sql";
import { externalReference, type NormalizedRecord } from "../domain/normalize";
import { type Binding, findCandidates } from "./candidates";
import { type LocalKind, localSnapshot, sameSnapshot } from "./local-snapshot";
import { billedNativeMoney, nativeReviewMoney } from "./native-review-money";
import type { RecordContext } from "./record-context";
import { refreshUntouchedReview, reviewSnapshot } from "./review-snapshot";
import { forgetExternalRecords, refreshAppliedSnapshots } from "./review-tracking";
import type { YieldRecalculations } from "./yield-recalculations";

export interface ExternalRecord extends Record<string, unknown> {
	id: string;
	snapshot: NormalizedRecord;
	appliedSnapshot: Record<string, unknown> | null;
	localKind: LocalKind | null;
	localId: string | null;
	importId: string | null;
	reviewItemId: string | null;
	state: string;
}
export type ProcessOutcome = "imported" | "linked" | "pending" | "unchanged";
/** A store can only be named on outflows; the provider's counterparty fills it when the user has not. */
const storeFor = (remote: NormalizedRecord) => (remote.amount < 0 ? remote.storeName : null);
const enrichmentless = (value: object) => ({
	...value,
	aliases: [],
	identity: "",
	storeName: null,
	tags: [],
});
const dateObject = (date: string) => new Date(`${date}T00:00:00Z`);
function transactionInput(
	binding: Binding,
	remote: NormalizedRecord,
	externalId: string,
): ImportItemToApprove {
	return {
		amount: Math.abs(remote.amount),
		date: dateObject(remote.date),
		description: remote.description,
		destinationFinancialAccountId: remote.amount >= 0 ? binding.financialAccountId : null,
		externalId,
		id: crypto.randomUUID(),
		isHidden: false,
		isReconciled: false,
		originFinancialAccountId: remote.amount < 0 ? binding.financialAccountId : null,
		paymentCreditCardId: null,
		reconciledImportItemId: null,
		reconciledTransactionId: null,
		storeName: remote.operation === "YIELD" ? null : storeFor(remote),
		time: remote.time,
		transferCounterpartExternalId: null,
		type: remote.operation === "YIELD" ? "YIELD" : remote.amount < 0 ? "EXPENSE" : "INCOME",
	};
}
async function addAliases(userId: string, accountId: string, recordId: string, aliases: string[]) {
	for (const alias of aliases) {
		await executeRaw(
			`INSERT INTO "BankSyncIdentity" ("userId", "remoteAccountId", "externalId", "recordId") VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
			[userId, accountId, alias, recordId],
		);
		const [existing] = await queryRaw<{ recordId: string }>(
			'SELECT "recordId" FROM "BankSyncIdentity" WHERE "userId"=$1 AND "remoteAccountId"=$2 AND "externalId"=$3',
			[userId, accountId, alias],
		);
		if (existing?.recordId !== recordId) throw new Error("Conflito de identidade bancária");
	}
}
async function bindLocal(
	recordId: string,
	userId: string,
	binding: Binding,
	remote: NormalizedRecord,
	kind: LocalKind,
	localId: string,
) {
	if (kind === "TRANSACTION") {
		for (const alias of remote.aliases)
			await executeRaw(
				`INSERT INTO "TransactionExternalReference" ("id", "transactionId", "financialAccountId", "externalId") VALUES ($1,$2,$3,$4) ON CONFLICT ("financialAccountId", "externalId") DO NOTHING`,
				[
					crypto.randomUUID(),
					localId,
					binding.financialAccountId,
					externalReference(userId, binding.remoteAccountId, alias),
				],
			);
	}
	const applied = await localSnapshot(kind, localId, userId);
	await executeRaw(
		`UPDATE "BankSyncRecord" SET "state"='APPLIED', "localKind"=$2, "localId"=$3, "appliedSnapshot"=$4::jsonb, "reviewItemId"=NULL, "importId"=NULL, "updatedAt"=now() WHERE "id"=$1`,
		[recordId, kind, localId, JSON.stringify(applied)],
	);
}
/** One bank record never holds two drafts: a draft left from an earlier pass is replaced by the new one. */
async function dropStaleDrafts(userId: string, reference: string, card: boolean) {
	const [item, batch, link, entity] = card
		? ["CreditCardImportItem", "CreditCardImport", "creditCardImportId", "CREDIT_CARD_IMPORT_ITEM"]
		: ["TransactionImportItem", "TransactionImport", "transactionImportId", "TRANSACTION_IMPORT_ITEM"];
	const stale = await queryRaw<{ batchId: string; id: string }>(
		`SELECT i."id", i."${link}" AS "batchId" FROM "${item}" i JOIN "${batch}" b ON b."id"=i."${link}" WHERE b."userId"=$1 AND b."provider"='BANK_SYNC' AND b."status"='PENDING' AND i."externalId"=$2`,
		[userId, reference],
	);
	if (!stale.length) return;
	const ids = stale.map(row => row.id);
	await executeRaw(`DELETE FROM "TagAssignment" WHERE "entityType"=$1 AND "entityId"=ANY($2::text[])`, [
		entity,
		ids,
	]);
	await executeRaw(`DELETE FROM "${item}" WHERE "id"=ANY($1::text[])`, [ids]);
	await executeRaw(
		`DELETE FROM "${batch}" b WHERE b."id"=ANY($1::text[]) AND NOT EXISTS (SELECT 1 FROM "${item}" i WHERE i."${link}"=b."id")`,
		[[...new Set(stale.map(row => row.batchId))]],
	);
}
async function createReview(
	userId: string,
	binding: Binding,
	record: ExternalRecord,
	remote: NormalizedRecord,
) {
	remote = await nativeReviewMoney(
		remote,
		binding.creditCardId
			? await creditCardCurrency(binding.creditCardId)
			: await resolveImportFiatCode(binding.financialAccountId!, remote.currency, userId),
	);
	const itemId = crypto.randomUUID();
	const reference = externalReference(userId, binding.remoteAccountId, remote.identity);
	await dropStaleDrafts(userId, reference, Boolean(binding.creditCardId));
	let importId: string;
	if (binding.creditCardId) {
		// Missing calendar is visibly marked; these placeholders cannot pass approval until resolved.
		const batch = await findOrCreateBankSyncCardBatch({
			calendarKnown: !remote.incomplete.includes("calendar"),
			creditCardId: binding.creditCardId,
			dueDate: dateObject(remote.dueDate ?? remote.date),
			fileName: remote.incomplete.includes("calendar")
				? "Sincronização bancária - sem calendário da fatura"
				: "Sincronização bancária - revisão",
			statementDate: dateObject(remote.statementDate ?? remote.date),
			userId,
		});
		importId = batch.id;
		await executeRaw(
			`INSERT INTO "CreditCardImportItem" ("id", "creditCardImportId", "externalId", "purchaseDate", "time", "description", "totalAmount", "installments", "currentInstallment", "installmentAmount", "isStatementCharge", "metadataMissing", "storeName") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13)`,
			[
				itemId,
				importId,
				reference,
				remote.date,
				remote.time,
				remote.description.slice(0, 500),
				remote.totalAmount ?? 0,
				Math.max(1, remote.installments),
				Math.max(1, remote.installmentNumber),
				remote.amount,
				remote.operation === "CHARGE",
				JSON.stringify(remote.incomplete),
				remote.storeName,
			],
		);
	} else {
		const batch = await findOrCreateBankSyncTransactionBatch({
			fileName: "Sincronização bancária - revisão",
			financialAccountId: binding.financialAccountId!,
			userId,
		});
		importId = batch.id;
		const item = transactionInput(binding, remote, reference);
		await executeRaw(
			`INSERT INTO "TransactionImportItem" ("id", "transactionImportId", "externalId", "amount", "date", "time", "description", "type", "originFinancialAccountId", "destinationFinancialAccountId", "storeName") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
			[
				itemId,
				importId,
				reference,
				item.amount,
				remote.date,
				remote.time,
				remote.description.slice(0, 1000),
				item.type,
				item.originFinancialAccountId,
				item.destinationFinancialAccountId,
				item.type === "EXPENSE" ? item.storeName : null,
			],
		);
	}
	await replaceEntityTags({
		entityIds: [itemId],
		entityType: binding.creditCardId ? "CREDIT_CARD_IMPORT_ITEM" : "TRANSACTION_IMPORT_ITEM",
		tags: remote.tags,
		userId,
	});
	await executeRaw(
		`UPDATE "BankSyncRecord" SET "state"='REVIEW', "reviewItemId"=$2, "importId"=$3, "appliedSnapshot"=$4::jsonb, "updatedAt"=now() WHERE "id"=$1`,
		[
			record.id,
			itemId,
			importId,
			JSON.stringify(await reviewSnapshot(itemId, Boolean(binding.creditCardId))),
		],
	);
	return "pending" as const;
}
async function applyRemote(
	userId: string,
	binding: Binding,
	remote: NormalizedRecord,
	localId?: string | null,
	correcting = false,
	localKind?: LocalKind | null,
	yields?: YieldRecalculations,
	keepDescription = false,
) {
	const requestYieldRecalculation = (date: Date, cause: string) =>
		yields && binding.financialAccountId
			? yields.add(binding.financialAccountId, date)
			: enqueueAccountYieldRecalculation(binding.financialAccountId!, date, cause);
	const reference = externalReference(userId, binding.remoteAccountId, remote.identity);
	if (!binding.creditCardId) {
		const input = transactionInput(binding, remote, reference);
		if (localKind === "YIELD") input.type = "YIELD";
		if (localId && input.type !== "YIELD") {
			const tags = await getTagsByEntity("TRANSACTION", [localId]);
			const split = await getDebtSplitInput({ transactionId: localId });
			const [old] = await queryRaw<{
				description: string | null;
				isHidden: boolean;
				storeName: string | null;
				paymentCreditCardId: string | null;
			}>(
				'SELECT "description", "isHidden", "storeName", "paymentCreditCardId" FROM "Transaction" WHERE "id"=$1 AND "userId"=$2',
				[localId, userId],
			);
			// The user's own store and tags always win; the provider's enrichment only fills what is empty.
			const kept = {
				storeName: old?.storeName ?? (input.type === "EXPENSE" ? input.storeName : null),
				tags: tags.get(localId)?.length ? tags.get(localId)! : remote.tags,
			};
			if (kept.storeName) await resolveStore(userId, kept.storeName);
			await withTransaction(tx =>
				persistReconciledImportItem(
					tx,
					{
						...input,
						// A recurrence names its occurrences; only the bank's value, date and time replace the generated ones.
						description:
							keepDescription && old?.description ? old.description : input.description,
						externalId: null,
						isHidden: old?.isHidden ?? false,
						paymentCreditCardId: old?.paymentCreditCardId ?? null,
						reconciledTransactionId: localId,
						storeName: kept.storeName,
					},
					kept.tags,
					binding.financialAccountId!,
				),
			);
			await requestYieldRecalculation(
				new Date(`${remote.date}T00:00:00`),
				`bank-sync:${localId}:${crypto.randomUUID()}`,
			);
			if (old?.paymentCreditCardId)
				await withTransaction(tx => recalculateStatementPayments(tx, [old.paymentCreditCardId!]));
			if (split)
				await replaceDebtSplit({
					amount: input.amount,
					split,
					target: { transactionId: localId },
					userId,
				});
			return { id: localId, kind: "TRANSACTION" as const };
		}
		const [previousYield] =
			input.type === "YIELD"
				? await queryRaw<{ amount: string; origin: string }>(
						`SELECT "amount"::text AS "amount", "origin" FROM "FinancialAccountYield" WHERE "financialAccountId"=$1 AND "date"=$2`,
						[binding.financialAccountId, input.date],
					)
				: [];
		if (input.storeName && input.type === "EXPENSE") await resolveStore(userId, input.storeName);
		else input.storeName = null;
		const id = await withTransaction(tx =>
			persistImportItem(
				tx,
				input,
				input.type === "YIELD" ? [] : remote.tags,
				binding.financialAccountId!,
				userId,
			),
		);
		if (input.type !== "YIELD")
			await requestYieldRecalculation(new Date(`${remote.date}T00:00:00`), `bank-sync:${id}`);
		if (input.type === "YIELD") {
			const [saved] = await queryRaw<{ id: string }>(
				`SELECT "id" FROM "FinancialAccountYield" WHERE "financialAccountId"=$1 AND "date"=$2`,
				[binding.financialAccountId, input.date],
			);
			// The bank's value replaced the calculated one, so the days after it compound on a different balance.
			if (previousYield?.origin !== "USER" || Number(previousYield.amount) !== input.amount)
				await requestYieldRecalculation(
					new Date(`${remote.date}T00:00:00`),
					`bank-sync:yield:${saved.id}`,
				);
			return { id: saved.id, kind: "YIELD" as const };
		}
		return { id: id!, kind: "TRANSACTION" as const };
	}
	const [card] = await queryRaw<
		Parameters<typeof materializeImportedPurchase>[0] & Record<string, unknown>
	>(
		`SELECT c.*, a."userId" FROM "CreditCard" c JOIN "FinancialAccount" a ON a."id"=c."financialAccountId" WHERE c."id"=$1 AND a."userId"=$2`,
		[binding.creditCardId, userId],
	);
	if (!card) throw new Error("Vínculo incompatível");
	if (localId && remote.operation === "CHARGE") {
		await mutateCreditBook(userId, binding.creditCardId, book => {
			const charge = book.charges.find(c => c.id === localId);
			if (!charge) throw new Error("Encargo não encontrado");
			charge.statementId = synchronizeImportedStatementDates(book, {
				dueDate: remote.dueDate!,
				statementDate: remote.statementDate!,
			}).id;
			charge.amountCents = moneyCents(remote.amount, 1, book.card.currency);
			charge.chargeDate = remote.date;
			charge.description = remote.description;
			charge.time = remote.time;
		});
		return { id: localId, kind: "CHARGE" as const };
	}
	const previous = localId ? await localSnapshot("PURCHASE", localId, userId) : null;
	const tags = localId ? await getTagsByEntity("CREDIT_PURCHASE", [localId]) : new Map();
	const keptStore =
		(previous?.entity as { storeName?: string } | undefined)?.storeName ??
		(remote.amount > 0 ? remote.storeName : null);
	if (keptStore) await resolveStore(userId, keptStore);
	const id = await materializeImportedPurchase(card, {
		...remote,
		allowBankCorrection: correcting,
		currentInstallment: remote.installmentNumber,
		dueDate: dateObject(remote.dueDate!),
		existingRootId: localId ?? null,
		externalId: reference,
		installmentAmount: remote.amount,
		isStatementCharge: remote.operation === "CHARGE",
		purchaseDate: dateObject(remote.date),
		statementDate: dateObject(remote.statementDate!),
		storeName: keptStore,
		tags: tags.get(localId ?? "")?.length ? tags.get(localId ?? "")! : remote.tags,
		totalAmount: remote.totalAmount!,
	});
	return { id, kind: remote.operation === "CHARGE" ? ("CHARGE" as const) : ("PURCHASE" as const) };
}

/** Records bound to the same local entry follow it when none of them had diverged from it. */
async function refreshSiblingSnapshots(
	userId: string,
	localId: string,
	before: Record<string, unknown>,
	after: Record<string, unknown> | null,
) {
	const siblings = await queryRaw<{ id: string; appliedSnapshot: Record<string, unknown> }>(
		`SELECT "id", "appliedSnapshot" FROM "BankSyncRecord" WHERE "userId"=$1 AND "localId"=$2 AND "state"='APPLIED'`,
		[userId, localId],
	);
	for (const sibling of siblings)
		if (sameSnapshot(sibling.appliedSnapshot, before))
			await executeRaw(`UPDATE "BankSyncRecord" SET "appliedSnapshot"=$2::jsonb WHERE "id"=$1`, [
				sibling.id,
				JSON.stringify(after),
			]);
}
/** The provider's enrichment only fills what the user left empty, so it is safe on entries the user has edited. */
async function enrichApplied(
	userId: string,
	binding: Binding,
	remote: NormalizedRecord,
	kind: LocalKind,
	localId: string,
) {
	if (!remote.storeName && !remote.tags.length) return;
	const before = await localSnapshot(kind, localId, userId);
	if (!before) return;
	const entity = before.entity as { storeName?: string | null };
	const hasTags = ((before.tags as unknown[] | undefined) ?? []).length > 0;
	const store = !entity.storeName && remote.amount < 0 ? remote.storeName : null;
	const tags = hasTags ? [] : remote.tags;
	if (kind === "TRANSACTION") {
		if (store) {
			await resolveStore(userId, store);
			await executeRaw(
				`UPDATE "Transaction" SET "storeName"=$2, "updatedAt"=now() WHERE "id"=$1 AND "userId"=$3`,
				[localId, store, userId],
			);
		}
		if (tags.length)
			await replaceEntityTags({ entityIds: [localId], entityType: "TRANSACTION", tags, userId });
	} else if (kind === "PURCHASE" && binding.creditCardId) {
		const cardStore = !entity.storeName && remote.amount > 0 ? remote.storeName : null;
		if (!cardStore && !tags.length) return;
		if (cardStore) await resolveStore(userId, cardStore);
		await mutateCreditBook(userId, binding.creditCardId, book => {
			const purchase = book.purchases.find(p => p.id === localId);
			if (!purchase) return;
			if (cardStore) purchase.storeName = cardStore;
			if (tags.length) purchase.tags = [...tags];
		});
	} else return;
	await refreshSiblingSnapshots(userId, localId, before, await localSnapshot(kind, localId, userId));
}

async function safelyApplyRemote(
	userId: string,
	binding: Binding,
	record: ExternalRecord,
	remote: NormalizedRecord,
	localId?: string | null,
	correcting = false,
	yields?: YieldRecalculations,
	keepDescription = false,
) {
	await executeRaw("SAVEPOINT bank_sync_apply");
	try {
		const kind = binding.creditCardId
			? remote.operation === "CHARGE"
				? "CHARGE"
				: "PURCHASE"
			: record.localKind === "YIELD"
				? "YIELD"
				: "TRANSACTION";
		const before = localId ? await localSnapshot(kind, localId, userId) : null;
		const result = await applyRemote(
			userId,
			binding,
			remote,
			localId,
			correcting,
			record.localKind,
			yields,
			keepDescription,
		);
		if (before && localId)
			await refreshSiblingSnapshots(
				userId,
				localId,
				before,
				await localSnapshot(result.kind, result.id, userId),
			);
		await executeRaw("RELEASE SAVEPOINT bank_sync_apply");
		return result;
	} catch (error) {
		await executeRaw("ROLLBACK TO SAVEPOINT bank_sync_apply");
		await executeRaw("RELEASE SAVEPOINT bank_sync_apply");
		if (
			!(error instanceof RangeError) &&
			(!(error instanceof HttpException) || ![400, 409, 422].includes(error.statusCode))
		)
			throw error;
		await createReview(userId, binding, record, remote);
		return null;
	}
}

/**
 * An untouched bank-sync draft is dropped when a fresh look finds nothing left to decide: a yield always settles,
 * a transaction settles when exactly one entry of the account matches it. Drafts the user touched stay as they are.
 */
async function dissolveResolvableReview(
	userId: string,
	binding: Binding,
	recordId: string,
	remote: NormalizedRecord,
	nativeCurrency: string,
	context?: RecordContext,
) {
	if (binding.creditCardId)
		return dissolveResolvableCardReview(userId, binding, recordId, remote, nativeCurrency, context);
	if (
		remote.pending ||
		remote.currency !== nativeCurrency ||
		remote.incomplete.length ||
		(remote.operation !== "TRANSACTION" && remote.operation !== "YIELD")
	)
		return false;
	const [fresh] = await queryRaw<{
		reviewItemId: string | null;
		appliedSnapshot: Record<string, unknown> | null;
		localId: string | null;
	}>(`SELECT "reviewItemId", "appliedSnapshot", "localId" FROM "BankSyncRecord" WHERE "id"=$1`, [recordId]);
	const applied = fresh?.appliedSnapshot;
	if (!fresh?.reviewItemId || !applied?.review) return false;
	const untouched =
		!("creditCardImportId" in (applied.review as Record<string, unknown>)) &&
		sameSnapshot(
			((applied.tags as Array<{ tag: string }> | undefined) ?? []).map(row => row.tag).sort(),
			[...remote.tags].sort(),
		) &&
		(applied.debt as unknown[] | undefined)?.length === 0 &&
		sameSnapshot(await reviewSnapshot(fresh.reviewItemId, false), applied);
	if (!untouched) return false;
	const [draft] = await queryRaw<{ provider: string; transactionImportId: string }>(
		`SELECT b."provider", i."transactionImportId" FROM "TransactionImportItem" i JOIN "TransactionImport" b ON b."id"=i."transactionImportId" WHERE i."id"=$1 AND b."status"='PENDING'`,
		[fresh.reviewItemId],
	);
	if (draft?.provider !== "BANK_SYNC") return false;
	const candidates = (await findCandidates(userId, binding, remote, { context, recordId })).filter(
		candidate => candidate.id !== fresh.reviewItemId,
	);
	// Only an ambiguous draft stays: no candidate means the bank record is simply new.
	// A record once bound to an entry (its correction is the draft) is never imported again as new.
	const settled =
		(candidates.length === 0 && (remote.operation === "YIELD" || !fresh.localId)) ||
		(candidates.length === 1 && candidates[0].auto);
	if (!settled) return false;
	await executeRaw(
		`UPDATE "BankSyncRecord" SET "state"='NEW', "reviewItemId"=NULL, "importId"=NULL, "appliedSnapshot"=NULL, "updatedAt"=now() WHERE "id"=$1`,
		[recordId],
	);
	await executeRaw(
		`DELETE FROM "TagAssignment" WHERE "entityType"='TRANSACTION_IMPORT_ITEM' AND "entityId"=$1`,
		[fresh.reviewItemId],
	);
	await executeRaw(`DELETE FROM "TransactionImportItem" WHERE "id"=$1`, [fresh.reviewItemId]);
	await executeRaw(
		`DELETE FROM "TransactionImport" b WHERE b."id"=$1 AND NOT EXISTS (SELECT 1 FROM "TransactionImportItem" i WHERE i."transactionImportId"=b."id")`,
		[draft.transactionImportId],
	);
	return true;
}

/**
 * A card draft nobody edited is dropped when the bank's purchase matches exactly one purchase already on the card
 * (same day, plan and value, held by no other record): the record then links to it on this pass instead of waiting
 * for a review whose only choice is that purchase.
 */
async function dissolveResolvableCardReview(
	userId: string,
	binding: Binding,
	recordId: string,
	remote: NormalizedRecord,
	nativeCurrency: string,
	context?: RecordContext,
) {
	if (remote.pending || remote.operation !== "PURCHASE" || remote.currency !== nativeCurrency) return false;
	const [draft] = await queryRaw<{ batchId: string; id: string; localId: string | null }>(
		`SELECT i."id", i."creditCardImportId" AS "batchId", r."localId" FROM "BankSyncRecord" r JOIN "CreditCardImportItem" i ON i."id"=r."reviewItemId" JOIN "CreditCardImport" b ON b."id"=i."creditCardImportId" WHERE r."id"=$1 AND b."provider"='BANK_SYNC' AND b."status"='PENDING' AND COALESCE(jsonb_array_length(to_jsonb(i."editedFields")), 0)=0 AND NOT i."isStatementCharge" AND NOT EXISTS (SELECT 1 FROM "DebtSplit" d WHERE d."creditCardImportItemId"=i."id") AND NOT EXISTS (SELECT 1 FROM "TagAssignment" t WHERE t."entityType"='CREDIT_CARD_IMPORT_ITEM' AND t."entityId"=i."id" AND t."tag" <> ALL($2::text[]))`,
		[recordId, remote.tags],
	);
	if (!draft) return false;
	const candidates = (await findCandidates(userId, binding, remote, { context, recordId })).filter(
		candidate => candidate.id !== draft.id,
	);
	const [candidate] = candidates;
	// Without a candidate the purchase is new and needs the statement calendar to be created.
	const resolvable = candidates.length
		? candidates.length === 1 &&
			candidate.auto &&
			candidate.source === "LOCAL" &&
			(!remote.incomplete.length || bindsExistingCardEntry(binding, remote, candidates))
		: !draft.localId && !remote.incomplete.length;
	if (!resolvable) return false;
	await executeRaw(
		`UPDATE "BankSyncRecord" SET "state"='NEW', "reviewItemId"=NULL, "importId"=NULL, "appliedSnapshot"=NULL, "updatedAt"=now() WHERE "id"=$1`,
		[recordId],
	);
	await executeRaw(
		`DELETE FROM "TagAssignment" WHERE "entityType"='CREDIT_CARD_IMPORT_ITEM' AND "entityId"=$1`,
		[draft.id],
	);
	await executeRaw(`DELETE FROM "CreditCardImportItem" WHERE "id"=$1`, [draft.id]);
	await executeRaw(
		`DELETE FROM "CreditCardImport" b WHERE b."id"=$1 AND NOT EXISTS (SELECT 1 FROM "CreditCardImportItem" i WHERE i."creditCardImportId"=b."id")`,
		[draft.batchId],
	);
	return true;
}

/**
 * A card draft the review already matched to one purchase of the card (the "Conciliada" badge) and the user did not edit
 * is that purchase: the record binds to it on the spot and the draft goes away. The review copied the purchase's store,
 * tags and split into the draft, so those say nothing about edits; the purchase keeps its own values.
 */
export async function linkReconciledCardDraft(
	userId: string,
	binding: Binding,
	record: ExternalRecord,
	remote: NormalizedRecord,
	context?: RecordContext,
): Promise<ProcessOutcome | null> {
	if (remote.pending || remote.operation !== "PURCHASE" || !record.reviewItemId) return null;
	const [draft] = await queryRaw<{ batchId: string; purchaseId: string }>(
		`SELECT i."creditCardImportId" AS "batchId", i."reconciledCreditPurchaseId" AS "purchaseId" FROM "CreditCardImportItem" i JOIN "CreditCardImport" b ON b."id"=i."creditCardImportId" WHERE i."id"=$1 AND b."provider"='BANK_SYNC' AND b."status"='PENDING' AND i."reconciledCreditPurchaseId" IS NOT NULL AND NOT i."isStatementCharge" AND COALESCE(jsonb_array_length(to_jsonb(i."editedFields")), 0)=0`,
		[record.reviewItemId],
	);
	if (!draft) return null;
	const candidate = (await findCandidates(userId, binding, remote, { context, recordId: record.id })).find(
		found => found.id === draft.purchaseId && found.source === "LOCAL",
	);
	// Another bank record already holding this installment makes it a different purchase.
	if (!candidate || Number(candidate.raw.boundRecords) > 0) return null;
	await bindLocal(record.id, userId, binding, remote, "PURCHASE", candidate.id);
	await executeRaw(
		`DELETE FROM "TagAssignment" WHERE "entityType"='CREDIT_CARD_IMPORT_ITEM' AND "entityId"=$1`,
		[record.reviewItemId],
	);
	await executeRaw(`DELETE FROM "CreditCardImportItem" WHERE "id"=$1`, [record.reviewItemId]);
	await executeRaw(
		`DELETE FROM "CreditCardImport" b WHERE b."id"=$1 AND NOT EXISTS (SELECT 1 FROM "CreditCardImportItem" i WHERE i."creditCardImportId"=b."id")`,
		[draft.batchId],
	);
	context?.touch?.("reviews");
	return "linked";
}

/**
 * A bank transaction whose account was deleted keeps no origin nor destination. It returns to the account the bank
 * account is bound to, on the side its type implies. Separated financial history and card payments stay as they are.
 */
async function reattachOrphanTransaction(
	id: string,
	userId: string,
	binding: Binding,
	yields?: YieldRecalculations,
) {
	const accountId = binding.financialAccountId;
	if (!accountId || binding.creditCardId) return false;
	const [row] = await queryRaw<{ date: string }>(
		`UPDATE "Transaction" t SET
		   "destinationFinancialAccountId"=CASE WHEN t."type"='INCOME' THEN $3 ELSE t."destinationFinancialAccountId" END,
		   "originFinancialAccountId"=CASE WHEN t."type"='EXPENSE' THEN $3 ELSE t."originFinancialAccountId" END,
		   "updatedAt"=now()
		 WHERE t."id"=$1 AND t."userId"=$2 AND t."originFinancialAccountId" IS NULL AND t."destinationFinancialAccountId" IS NULL
		   AND t."type" IN ('INCOME','EXPENSE') AND t."paymentCreditCardId" IS NULL
		   AND NOT EXISTS (SELECT 1 FROM "DetachedFinancialRecord" d WHERE d."entityType"='Transaction' AND d."entityId"=t."id")
		 RETURNING t."date"::text AS "date"`,
		[id, userId, accountId],
	);
	if (!row) return false;
	yields?.add(accountId, new Date(`${row.date}T12:00:00Z`));
	return true;
}

// Caller holds a user/config row lock and wraps each record plus counters in one transaction.
export async function processRecord(
	userId: string,
	binding: Binding,
	remote: NormalizedRecord,
	yields?: YieldRecalculations,
	context?: RecordContext,
): Promise<ProcessOutcome> {
	const existing = await queryRaw<ExternalRecord>(
		`SELECT DISTINCT ON (r."id") r.* FROM "BankSyncRecord" r JOIN "BankSyncIdentity" i ON i."recordId"=r."id" WHERE i."userId"=$1 AND i."remoteAccountId"=$2 AND i."externalId"=ANY($3::text[]) ORDER BY r."id"`,
		[userId, binding.remoteAccountId, remote.aliases],
	);
	if (existing.length > 1) throw new Error("Identidades bancárias conflitantes");
	let record = existing[0];
	if (!record) {
		const id = crypto.randomUUID();
		[record] = await queryRaw<ExternalRecord>(
			`INSERT INTO "BankSyncRecord" ("id", "userId", "remoteAccountId", "identity", "snapshot", "state") VALUES ($1,$2,$3,$4,$5::jsonb,'NEW') RETURNING *`,
			[id, userId, binding.remoteAccountId, remote.identity, JSON.stringify(remote)],
		);
	}
	await addAliases(userId, binding.remoteAccountId, record.id, remote.aliases);
	if (record.state === "DISCARDED") return "unchanged";
	const unchangedRemote = sameSnapshot(
		{ ...record.snapshot, aliases: [], identity: "" },
		{ ...remote, aliases: [], identity: "" },
	);
	await executeRaw(`UPDATE "BankSyncRecord" SET "snapshot"=$2::jsonb, "updatedAt"=now() WHERE "id"=$1`, [
		record.id,
		JSON.stringify(remote),
	]);
	if (remote.pending) {
		await executeRaw(
			`UPDATE "BankSyncRecord" SET "state"='BANK_PENDING' WHERE "id"=$1 AND "state" IN ('NEW','BANK_PENDING')`,
			[record.id],
		);
		return record.state === "BANK_PENDING" ? "unchanged" : "pending";
	}
	if (remote.operation === "PAYMENT" && binding.creditCardId) {
		await executeRaw(`UPDATE "BankSyncRecord" SET "state"='IGNORED' WHERE "id"=$1`, [record.id]);
		return "unchanged";
	}
	const nativeCurrency = binding.creditCardId
		? await creditCardCurrency(binding.creditCardId)
		: await resolveImportFiatCode(binding.financialAccountId!, remote.currency, userId);
	// The stored snapshot stays in the bank's original currency; everything below works on what the bank billed.
	const source = remote;
	remote = billedNativeMoney(remote, nativeCurrency) ?? remote;
	if (record.state === "REVIEW") {
		// Only untouched drafts follow bank corrections; user edits remain intact.
		if (!unchangedRemote) {
			await refreshUntouchedReview(record, await nativeReviewMoney(remote, nativeCurrency));
			context?.touch?.("reviews");
		}
		if (binding.creditCardId) {
			const linked = await linkReconciledCardDraft(userId, binding, record, remote, context);
			if (linked) return linked;
		}
		// A draft that is now unambiguous (a single matching entry, or a yield) settles itself on the next fetch.
		if (!(await dissolveResolvableReview(userId, binding, record.id, remote, nativeCurrency, context)))
			return "unchanged";
		context?.touch?.("reviews");
		record = { ...record, appliedSnapshot: null, importId: null, reviewItemId: null, state: "NEW" };
	}
	if (record.state === "APPLIED" && record.localId && record.localKind) {
		context?.claimed.add(record.localId);
		const current = await localSnapshot(record.localKind, record.localId, userId);
		if (!current) {
			// The local entry is gone: forget the record and collect it again as if it were new.
			await forgetExternalRecords([
				{ id: record.id, remoteAccountId: binding.remoteAccountId, userId },
			]);
			return processRecord(userId, binding, remote, yields, context);
		}
		// An entry left without any account (its account was deleted) belongs to the binding's account again.
		if (
			record.localKind === "TRANSACTION" &&
			(await reattachOrphanTransaction(record.localId, userId, binding, yields))
		) {
			await refreshAppliedSnapshots(userId, record.localId);
			return processRecord(userId, binding, remote, yields, context);
		}
		const entity = current.entity as Record<string, unknown>;
		const accountCompatible = binding.creditCardId
			? entity.creditCardId === binding.creditCardId
			: entity.originFinancialAccountId === binding.financialAccountId ||
				entity.destinationFinancialAccountId === binding.financialAccountId ||
				entity.financialAccountId === binding.financialAccountId;
		if (unchangedRemote) return "unchanged";
		// Only the provider's enrichment changed (e.g. the record predates it): fill the blanks, never review.
		if (accountCompatible && sameSnapshot(enrichmentless(record.snapshot), enrichmentless(source))) {
			await enrichApplied(userId, binding, remote, record.localKind, record.localId);
			context?.touch?.("entries");
			return "unchanged";
		}
		if (
			!accountCompatible ||
			!sameSnapshot(current, record.appliedSnapshot) ||
			entity.type === "TRANSFER" ||
			remote.currency !== nativeCurrency ||
			record.snapshot.operation !== remote.operation ||
			remote.incomplete.length ||
			remote.operation === "REFUND"
		)
			return createReview(
				userId,
				{
					...binding,
					creditCardId: binding.creditCardId ? String(entity.creditCardId) : null,
					financialAccountId: binding.creditCardId
						? null
						: String(
								entity.financialAccountId ??
									entity.originFinancialAccountId ??
									entity.destinationFinancialAccountId,
							),
				},
				record,
				remote,
			);
		const result = await safelyApplyRemote(
			userId,
			binding,
			record,
			remote,
			record.localId,
			true,
			yields,
			// Recurrence entries keep the name the schedule gave them.
			Boolean(entity.recurrenceId),
		);
		if (!result) return "pending";
		await bindLocal(record.id, userId, binding, remote, result.kind, result.id);
		return "imported";
	}
	const candidates =
		remote.operation === "REFUND"
			? []
			: await findCandidates(userId, binding, remote, { context, recordId: record.id });
	if (
		(remote.operation === "PAYMENT" &&
			!candidates.some(candidate => candidate.exact && candidate.raw.paymentCreditCardId)) ||
		remote.currency !== nativeCurrency ||
		(remote.incomplete.length && !bindsExistingCardEntry(binding, remote, candidates)) ||
		remote.operation === "REFUND" ||
		candidates.length > 1 ||
		(candidates.length === 1 && !candidates[0].auto)
	)
		return createReview(userId, binding, record, remote);
	const candidate = candidates[0];
	if (candidate?.source === "REVIEW") {
		await executeRaw(
			`UPDATE "BankSyncRecord" SET "state"='REVIEW', "reviewItemId"=$2, "importId"=$3 WHERE "id"=$1`,
			[record.id, candidate.id, candidate.importId],
		);
		context?.claimed.add(candidate.id);
		return "linked";
	}
	if (
		candidate &&
		binding.creditCardId &&
		(candidate.raw.hasImportedAmount === true || remote.operation === "CHARGE")
	) {
		await bindLocal(
			record.id,
			userId,
			binding,
			remote,
			remote.operation === "CHARGE" ? "CHARGE" : "PURCHASE",
			candidate.id,
		);
		return "linked";
	}
	if (candidate && !binding.creditCardId) {
		let target = candidate.id;
		if (candidate.recurrence) {
			// The bank is always right: its value, date and time replace what the recurrence generated.
			const result = await safelyApplyRemote(
				userId,
				binding,
				record,
				remote,
				candidate.id,
				false,
				yields,
				true,
			);
			if (!result) return "pending";
			target = result.id;
		}
		await bindLocal(record.id, userId, binding, remote, "TRANSACTION", target);
		context?.claimed.add(target);
		return "linked";
	}
	const result = await safelyApplyRemote(userId, binding, record, remote, candidate?.id, false, yields);
	if (!result) return "pending";
	await bindLocal(record.id, userId, binding, remote, result.kind, result.id);
	if (!binding.creditCardId) context?.claimed.add(result.id);
	return candidate ? "linked" : "imported";
}

/** A card record matched to an existing entry only links to it, so missing calendar or total cannot corrupt anything. */
function bindsExistingCardEntry(
	binding: Binding,
	remote: NormalizedRecord,
	candidates: Awaited<ReturnType<typeof findCandidates>>,
) {
	const [candidate] = candidates;
	return Boolean(
		binding.creditCardId &&
		candidates.length === 1 &&
		candidate.auto &&
		(candidate.source === "REVIEW" ||
			candidate.raw.hasImportedAmount === true ||
			remote.operation === "CHARGE"),
	);
}
