import { executeRaw, queryRaw } from "~/shared/infra/sql";
import { externalReference, type NormalizedRecord } from "../domain/normalize";
import { type LocalKind, localSnapshot } from "./local-snapshot";
// Called inside the same financial transaction, before a reviewed item is removed.
export async function settleExternalReview(itemId: string, localKind?: LocalKind, localId?: string) {
	return settleExternalReviews([{ itemId, localId, localKind }]);
}

export async function settleExternalReviews(
	items: readonly { itemId: string; localKind?: LocalKind; localId?: string }[],
) {
	if (!items.length) return;
	const targets = new Map(items.map(item => [item.itemId, item]));
	const records = await queryRaw<{
		id: string;
		reviewItemId: string;
		userId: string;
		remoteAccountId: string;
		snapshot: NormalizedRecord;
	}>(
		'SELECT "id", "reviewItemId", "userId", "remoteAccountId", "snapshot" FROM "BankSyncRecord" WHERE "reviewItemId"=ANY($1::text[]) ORDER BY "id" FOR UPDATE',
		[[...targets.keys()]],
	);
	for (const record of records) {
		const { itemId, localKind, localId } = targets.get(record.reviewItemId)!;
		if (localKind === "TRANSACTION" && localId) {
			const [source] = await queryRaw<{ financialAccountId: string }>(
				`SELECT b."financialAccountId" FROM "TransactionImport" b JOIN "TransactionImportItem" i ON i."transactionImportId"=b."id" WHERE i."id"=$1`,
				[itemId],
			);
			if (source)
				for (const alias of record.snapshot.aliases)
					await executeRaw(
						`INSERT INTO "TransactionExternalReference" ("id","transactionId","financialAccountId","externalId") VALUES ($1,$2,$3,$4) ON CONFLICT ("financialAccountId","externalId") DO NOTHING`,
						[
							crypto.randomUUID(),
							localId,
							source.financialAccountId,
							externalReference(record.userId, record.remoteAccountId, alias),
						],
					);
		}
		const snapshot = localKind && localId ? await localSnapshot(localKind, localId, record.userId) : null;
		if (!snapshot) {
			await forgetExternalRecords([record]);
			continue;
		}
		await executeRaw(
			`UPDATE "BankSyncRecord" SET "state"='APPLIED', "localKind"=$2, "localId"=$3, "appliedSnapshot"=$4::jsonb, "reviewItemId"=NULL, "importId"=NULL, "updatedAt"=now() WHERE "id"=$1`,
			[record.id, localKind ?? null, localId ?? null, JSON.stringify(snapshot)],
		);
	}
}

/**
 * Discarding or deleting a bank record erases every trace of it, as if it had never been collected, and
 * rewinds the checkpoint of its remote account only as far back as the record's bank date (never later than
 * the provider's update of it), so the next read lists it again without re-reading the whole history.
 */
export async function forgetExternalRecords(
	records: readonly { id: string; userId: string; remoteAccountId: string }[],
) {
	if (!records.length) return;
	const ids = records.map(record => record.id);
	await executeRaw(
		`UPDATE "BankSyncBinding" b SET "syncedThrough"=m."earliest" FROM "BankSyncConnection" c,
		 (SELECT r."userId", r."remoteAccountId", min((r."snapshot"->>'date')::date)::timestamp AS "earliest" FROM "BankSyncRecord" r WHERE r."id"=ANY($1::text[]) GROUP BY r."userId", r."remoteAccountId") m
		 WHERE c."id"=b."connectionId" AND c."userId"=m."userId" AND b."remoteAccountId"=m."remoteAccountId" AND b."syncedThrough" > m."earliest"`,
		[ids],
	);
	await executeRaw(`DELETE FROM "BankSyncIdentity" WHERE "recordId"=ANY($1::text[])`, [ids]);
	await executeRaw(`DELETE FROM "BankSyncRecord" WHERE "id"=ANY($1::text[])`, [ids]);
}

export async function refreshAppliedSnapshots(userId: string, localId: string) {
	return refreshAppliedSnapshotsForIds(userId, [localId]);
}

export async function refreshAppliedSnapshotsForIds(userId: string, localIds: readonly string[]) {
	if (!localIds.length) return;
	const records = await queryRaw<{ id: string; localKind: LocalKind; localId: string }>(
		`SELECT "id", "localKind", "localId" FROM "BankSyncRecord" WHERE "userId"=$1 AND "localId"=ANY($2::text[]) AND "state"='APPLIED' ORDER BY "id" FOR UPDATE`,
		[userId, [...new Set(localIds)]],
	);
	for (const record of records)
		await executeRaw(`UPDATE "BankSyncRecord" SET "appliedSnapshot"=$2::jsonb WHERE "id"=$1`, [
			record.id,
			JSON.stringify(await localSnapshot(record.localKind, record.localId, userId)),
		]);
}

/** Discarding a batch forgets its records: the bank sync collects them again on the next read. */
export async function discardExternalReviews(itemIds: readonly string[]) {
	if (!itemIds.length) return;
	await forgetExternalRecords(
		await queryRaw<{ id: string; userId: string; remoteAccountId: string }>(
			'SELECT "id", "userId", "remoteAccountId" FROM "BankSyncRecord" WHERE "reviewItemId"=ANY($1::text[]) ORDER BY "id" FOR UPDATE',
			[[...new Set(itemIds)]],
		),
	);
}
