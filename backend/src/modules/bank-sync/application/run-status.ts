import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";

export interface SyncError {
	connectionId: string;
	message: string;
	/** Set when the failure belongs to one account of the connection. */
	remoteAccountId?: string;
}
interface RunRow {
	id: string;
	status: string;
	processed: number;
	imported: number;
	linked: number;
	pending: number;
	errors: SyncError[] | string;
	startedAt: Date;
	finishedAt: Date | null;
}
const runView = (run: RunRow) => ({
	...run,
	// Runs queued with the column default store the double-encoded JSON string "[]", and raw queries
	// do not decode it: the response contract would reject every freshly queued run.
	errors: typeof run.errors === "string" ? (JSON.parse(run.errors) as SyncError[]) : run.errors,
	finishedAt: run.finishedAt?.toISOString() ?? null,
	startedAt: run.startedAt.toISOString(),
});
export type RunView = ReturnType<typeof runView>;
const runColumns = `"id", "status", "processed", "imported", "linked", "pending", "errors", "startedAt", "finishedAt"`;
/** One run's counters, as `syncStatus` reports them. */
export async function readRun(userId: string, runId: string) {
	const [run] = await queryRaw<RunRow & Record<string, unknown>>(
		`SELECT ${runColumns} FROM "BankSyncRun" WHERE "userId"=$1 AND "id"=$2`,
		[userId, runId],
	);
	return run ? runView(run) : null;
}
export async function syncStatus(userId: string, runId?: string) {
	const [run] = await queryRaw<RunRow & Record<string, unknown>>(
		`SELECT ${runColumns} FROM "BankSyncRun" WHERE "userId"=$1 ${runId ? 'AND "id"=$2' : 'AND "scope" IS NULL'} ORDER BY "startedAt" DESC LIMIT 1`,
		runId ? [userId, runId] : [userId],
	);
	if (runId && !run) throw new HttpException("Busca não encontrada", 404);
	const reviews = await queryRaw<{
		count: number;
		financialAccountId: string;
		importIds: string[];
		kind: string;
		name: string;
	}>(
		// The review opens whole imports: after reconciliation a record can sit in a manually uploaded statement,
		// so "count" is what those imports list, not how many sync records point at them.
		`SELECT g."kind", g."name", g."importIds", g."financialAccountId",
 CASE WHEN g."kind"='PURCHASE'
  THEN (SELECT count(*)::integer FROM "CreditCardImportItem" ci WHERE ci."creditCardImportId"=ANY(g."importIds"))
  ELSE (SELECT count(*)::integer FROM "TransactionImportItem" ti WHERE ti."transactionImportId"=ANY(g."importIds"))
 END AS "count"
 FROM (SELECT fa."id" AS "financialAccountId", CASE WHEN c."id" IS NOT NULL THEN 'PURCHASE' ELSE 'TRANSACTION' END AS "kind", COALESCE(fa."name", fa."institutionAlias", fi."name", 'Conta') AS "name",
 array_agg(DISTINCT r."importId" ORDER BY r."importId") AS "importIds"
 FROM "BankSyncRecord" r LEFT JOIN "CreditCardImport" c ON c."id"=r."importId" LEFT JOIN "TransactionImport" t ON t."id"=r."importId"
 LEFT JOIN "CreditCard" cc ON cc."id"=c."creditCardId"
 JOIN "FinancialAccount" fa ON fa."id"=COALESCE(cc."financialAccountId", t."financialAccountId")
 LEFT JOIN "FinancialInstitution" fi ON fi."id"=fa."institutionId"
 WHERE r."userId"=$1 AND r."state"='REVIEW' AND (c."status"='PENDING' OR (t."status"='PENDING' AND t."provider"='BANK_SYNC'))
 GROUP BY fa."id", fa."name", fa."institutionAlias", fi."name", (c."id" IS NOT NULL)) g ORDER BY 2`,
		[userId],
	);
	return { reviews, run: run ? runView(run) : null };
}
