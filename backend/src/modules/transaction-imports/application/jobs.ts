import { requireEditableOwner } from "~/modules/auth/ownership";
import { createUploadedCreditCardImport } from "~/modules/credit-card-imports/application/upload";
import { createEventEnvelope } from "~/shared/application/events";
import { HttpException } from "~/shared/errors";
import { withShareRecipients } from "~/shared/infra/cache/worker-cache-commands";
import { withWorkerCacheFence } from "~/shared/infra/cache/worker-cache-write";
import { PostgresOutbox } from "~/shared/infra/outbox";
import { userEventBus } from "~/shared/infra/realtime";
import { executeRaw, queryRaw, withRawTransaction } from "~/shared/infra/sql";
import { createUploadedTransactionImport } from "./upload";

type Kind = "account" | "credit-card";
type JobRow = Job & Record<string, unknown>;
interface Job {
	provider: string;
	password?: string;
	statementId?: string;
	id: string;
	batchId: string;
	userId: string;
	kind: Kind;
	scopeId: string;
	ordinal: number;
	fileName: string;
	fileType: string;
	fileBytes: string;
	status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
	importId: string | null;
	ignoredCount: number;
	error: string | null;
}
type Options = Pick<Job, "password" | "provider" | "statementId">;
const publish = (jobId: string) =>
	new PostgresOutbox().append(
		createEventEnvelope({
			aggregateId: jobId,
			aggregateType: "importFile",
			correlationId: jobId,
			eventType: "command.import-file",
			payload: { jobId },
			userIds: [],
		}),
	);

export async function enqueueImportBatch(
	userId: string,
	kind: Kind,
	scopeId: string,
	files: File[],
	options: Options,
) {
	if (!files.length) throw new HttpException("Selecione pelo menos um arquivo", 400);
	const batchId = crypto.randomUUID();
	await withRawTransaction(async () => {
		if (kind === "account") {
			const [owner] = await queryRaw<{ id: string }>(
				`SELECT "id" FROM "FinancialAccount" WHERE "id"=$1 AND "userId"=$2`,
				[scopeId, userId],
			);
			if (!owner) throw new HttpException("Recurso não encontrado", 404);
		} else await requireEditableOwner("CreditCard", scopeId, userId, "Cartão não encontrado");
		// All enqueues/claims for this scope use the same short transaction lock.
		await queryRaw("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
			`import-file:${kind}:${scopeId}`,
		]);
		for (const [ordinal, file] of files.entries()) {
			const id = crypto.randomUUID();
			await executeRaw(
				`INSERT INTO "ImportFileJob" ("id","batchId","userId","kind","scopeId","ordinal","status","fileName","fileType","fileBytes","provider","password","statementId") VALUES ($1,$2,$3,$4,$5,$6,'QUEUED',$7,$8,$9,$10,$11,$12)`,
				[
					id,
					batchId,
					userId,
					kind,
					scopeId,
					ordinal,
					file.name,
					file.type,
					Buffer.from(await file.arrayBuffer()).toString("base64"),
					options.provider,
					options.password ?? null,
					options.statementId ?? null,
				],
			);
			await publish(id);
		}
	});
	return { batchId };
}

export async function getImportBatch(userId: string, batchId: string) {
	const jobs = await queryRaw<JobRow>(
		`SELECT "ordinal","fileName","status","importId","ignoredCount","error" FROM "ImportFileJob" WHERE "userId"=$1 AND "batchId"=$2 ORDER BY "ordinal"`,
		[userId, batchId],
	);
	if (!jobs.length) throw new HttpException("Importação não encontrada", 404);
	return {
		batchId,
		results: jobs.map(j => ({
			error: j.error,
			fileName: j.fileName,
			ignoredCount: j.ignoredCount,
			importId: j.importId,
			index: j.ordinal,
			status: j.status,
			success: j.status === "SUCCEEDED",
		})),
		status: jobs.every(j => j.status === "SUCCEEDED" || j.status === "FAILED")
			? ("COMPLETED" as const)
			: jobs.some(j => j.status === "RUNNING" || j.status === "SUCCEEDED" || j.status === "FAILED")
				? ("RUNNING" as const)
				: ("QUEUED" as const),
	};
}

const claimableJob = `(j."status"='QUEUED' OR (j."status"='RUNNING' AND j."lockedUntil"<now())) AND NOT EXISTS (SELECT 1 FROM "ImportFileJob" p WHERE p."kind"=j."kind" AND p."scopeId"=j."scopeId" AND p."status" IN ('QUEUED','RUNNING') AND (p."createdAt",p."batchId",p."ordinal") < (j."createdAt",j."batchId",j."ordinal"))`;
const positiveInteger = (value: string | undefined, fallback: number) => {
	const parsed = Math.floor(Number(value));
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

/**
 * Claims, in one transaction, the first unfinished file of every destination of one user (the owner of
 * the oldest available file, any of their batches) that is not blocked by an earlier file. Users are never
 * mixed in a round, so one user's slow file cannot hold another's cache fence or slots. Files of the same destination stay serialized: their
 * successors are claimed by the next round of the drain.
 */
export async function claimAvailableImportFiles(token: string, limit: number, seen: string[]) {
	return withRawTransaction(async () => {
		const [oldest] = await queryRaw<{ userId: string }>(
			`SELECT j."userId" FROM "ImportFileJob" j WHERE j."id"<>ALL($1::text[]) AND ${claimableJob} ORDER BY j."createdAt",j."batchId",j."ordinal" LIMIT 1`,
			[seen],
		);
		if (!oldest) return [];
		const candidates = await queryRaw<{ id: string; kind: Kind; scopeId: string }>(
			`SELECT j."id",j."kind",j."scopeId" FROM "ImportFileJob" j WHERE j."userId"=$3 AND j."id"<>ALL($2::text[]) AND ${claimableJob} ORDER BY j."createdAt",j."batchId",j."ordinal" LIMIT $1`,
			[limit, seen, oldest.userId],
		);
		if (!candidates.length) return [];
		// Same lock as enqueue; sorted so concurrent drains never wait on each other in a cycle.
		for (const key of [...new Set(candidates.map(c => `import-file:${c.kind}:${c.scopeId}`))].sort())
			await queryRaw("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [key]);
		// Re-evaluated after the locks: another worker may have claimed or finished a file meanwhile.
		return queryRaw<JobRow>(
			`UPDATE "ImportFileJob" j SET "status"='RUNNING',"workerToken"=$2,"lockedUntil"=now()+interval '2 minutes' WHERE j."id"=ANY($1::text[]) AND ${claimableJob} RETURNING j.*`,
			[candidates.map(c => c.id), token],
		);
	});
}

async function runImportFile(job: JobRow, cardOwnerId: string, token: string) {
	const guard = async () => {
		const [live] = await queryRaw(
			`SELECT "id" FROM "ImportFileJob" WHERE "id"=$1 AND "workerToken"=$2 AND "status"='RUNNING' AND "lockedUntil">now() FOR UPDATE`,
			[job.id, token],
		);
		if (!live) throw new Error("Import worker lease lost");
	};
	const complete = async (result: { importId: string | null; ignoredCount: number }) => {
		await executeRaw(
			`UPDATE "ImportFileJob" SET "status"='SUCCEEDED',"importId"=$3,"ignoredCount"=$4,"fileBytes"=NULL,"password"=NULL,"workerToken"=NULL,"lockedUntil"=NULL,"finishedAt"=now() WHERE "id"=$1 AND "workerToken"=$2 AND "status"='RUNNING'`,
			[job.id, token, result.importId, result.ignoredCount],
		);
	};
	const file = new File([Buffer.from(job.fileBytes, "base64")], job.fileName, { type: job.fileType });
	if (job.kind === "account")
		await createUploadedTransactionImport(
			job.userId,
			{
				file,
				financialAccountId: job.scopeId,
				provider: job.provider as Parameters<typeof createUploadedTransactionImport>[1]["provider"],
			},
			guard,
			complete,
		);
	else
		await createUploadedCreditCardImport(
			cardOwnerId,
			{
				creditCardId: job.scopeId,
				file,
				password: job.password ?? undefined,
				provider: job.provider as Parameters<typeof createUploadedCreditCardImport>[1]["provider"],
				statementId: job.statementId ?? undefined,
			},
			guard,
			complete,
		);
}

const failImportFile = (job: JobRow, token: string) =>
	// Do not persist parser messages: they may contain PDF text or passwords.
	executeRaw(
		`UPDATE "ImportFileJob" SET "status"='FAILED',"error"='Não foi possível processar o arquivo',"fileBytes"=NULL,"password"=NULL,"workerToken"=NULL,"lockedUntil"=NULL,"finishedAt"=now() WHERE "id"=$1 AND "workerToken"=$2 AND "status"='RUNNING' AND "lockedUntil">now()`,
		[job.id, token],
	);

const notifyBatchProgress = (job: JobRow) =>
	// Clients waiting on the batch re-read it; a lost push falls back to their slow poll.
	userEventBus
		.publish([job.userId], {
			aggregateId: job.batchId,
			aggregateType: "importBatch",
			eventType: "progress",
		})
		.catch(error => console.warn("Failed to publish import batch progress", error));

/** Runs claimed files with at most `concurrency` in flight; each file keeps its own outcome. */
async function processClaimedFiles(
	jobs: JobRow[],
	token: string,
	concurrency: number,
	resolveOwner: (job: JobRow) => Promise<string>,
) {
	const owners = new Map<string, string>();
	await Promise.all(
		jobs.map(async job => {
			try {
				owners.set(job.id, await resolveOwner(job));
			} catch {
				await failImportFile(job, token);
				await notifyBatchProgress(job);
			}
		}),
	);
	const runnable = jobs.filter(job => owners.has(job.id));
	if (!runnable.length) return;
	// One lease renewal for every claimed file, including those still waiting for a free slot.
	let renewal = Promise.resolve();
	const timer = setInterval(() => {
		renewal = renewal
			.then(async () => {
				await executeRaw(
					`UPDATE "ImportFileJob" SET "lockedUntil"=now()+interval '2 minutes' WHERE "id"=ANY($1::text[]) AND "workerToken"=$2 AND "status"='RUNNING' AND "lockedUntil">now()`,
					[runnable.map(job => job.id), token],
				);
			})
			.catch(error => console.error("Import lease renewal failed", error));
	}, 20_000);
	try {
		// One cache fence and invalidation for the whole round instead of one per file.
		await withWorkerCacheFence(
			await withShareRecipients([...new Set([...runnable.map(job => job.userId), ...owners.values()])]),
			[
				"imports:pending",
				"imports:detail",
				"dashboard",
				"credit-cards:overview",
				"credit-cards:statements",
			],
			async () => {
				let next = 0;
				await Promise.all(
					Array.from({ length: Math.min(concurrency, runnable.length) }, async () => {
						while (next < runnable.length) {
							const job = runnable[next++]!;
							try {
								await runImportFile(job, owners.get(job.id)!, token);
							} catch {
								await failImportFile(job, token);
							}
							await notifyBatchProgress(job);
						}
					}),
				);
			},
		);
	} finally {
		clearInterval(timer);
		await renewal;
	}
}

/**
 * Drains every file available in the queue at once, across users, destinations and batches, instead of
 * one file per broker message. Messages of files already drained find nothing claimable and return.
 */
export async function handleImportFile() {
	const limit = positiveInteger(process.env.IMPORT_FILE_DRAIN_LIMIT, 8);
	const concurrency = positiveInteger(process.env.IMPORT_FILE_CONCURRENCY, 4);
	// A file whose lease was lost stays unfinished: it is left to recoverImportFiles, not retried in a loop.
	const seen: string[] = [];
	for (;;) {
		const token = crypto.randomUUID();
		const jobs = await claimAvailableImportFiles(token, limit, seen);
		if (!jobs.length) break;
		seen.push(...jobs.map(job => job.id));
		await processClaimedFiles(jobs, token, concurrency, job =>
			job.kind === "credit-card"
				? requireEditableOwner("CreditCard", job.scopeId, job.userId, "Cartão não encontrado")
				: Promise.resolve(job.userId),
		);
	}
	await recoverImportFiles();
}

export async function recoverImportFiles() {
	await withRawTransaction(async () => {
		const jobs = await queryRaw<{ id: string }>(
			`SELECT j."id" FROM "ImportFileJob" j WHERE ((j."status"='QUEUED' AND (j."lockedUntil" IS NULL OR j."lockedUntil"<now())) OR (j."status"='RUNNING' AND j."lockedUntil"<now())) AND NOT EXISTS (SELECT 1 FROM "ImportFileJob" p WHERE p."kind"=j."kind" AND p."scopeId"=j."scopeId" AND p."status" IN ('QUEUED','RUNNING') AND (p."createdAt",p."batchId",p."ordinal") < (j."createdAt",j."batchId",j."ordinal")) FOR UPDATE OF j SKIP LOCKED`,
		);
		for (const job of jobs) {
			await executeRaw(
				`UPDATE "ImportFileJob" SET "status"='QUEUED',"workerToken"=NULL,"lockedUntil"=now()+interval '2 minutes' WHERE "id"=$1`,
				[job.id],
			);
			await publish(job.id);
		}
	});
}
