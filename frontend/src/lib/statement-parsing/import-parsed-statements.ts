import type { CreditCardImportProvider } from "@zaimu/finance/statement-parsing/credit-card-statement";
import {
	type CreditCardImportSummary,
	type getCreditCardImportsBatchByBatchId,
	postCreditCardImportsParsedBatch,
} from "../api";
import type { ImportProgress } from "../api/import-job-progress";
import { expectLocalEcho, onImportBatchProgress } from "../realtime";
import { inChronologicalOrder } from "./chronological-order";
import { parseStatementPdf } from "./parse-statement-pdf";
import { runConcurrently, statementParseConcurrency } from "./run-concurrently";

export type StatementImportBatch = Awaited<ReturnType<typeof getCreditCardImportsBatchByBatchId>>["data"];

/**
 * Parses every PDF on this device in parallel, then sends all the extracted statements in a single
 * request, oldest statement first. The server applies them in that order against one copy of the card's book, because each
 * import reconciles against the previous ones, and reports each file on its own: a file that cannot
 * be parsed or imported does not stop the others.
 *
 * While the server works through the files it pushes each one's pending import over the realtime stream
 * (keyed by this request's correlation id), so `onImported` can show it before the batch ends. When a push
 * is missing or the request fails, the pending list may be off, and `onUnconfirmed` asks for a re-read.
 */
export async function importParsedCreditCardStatements({
	creditCardId,
	files,
	onImported,
	onProgress,
	onUnconfirmed,
	password,
	provider,
	statementId,
}: {
	creditCardId: string;
	files: File[];
	/** A file's pending import, as soon as the server processed it. */
	onImported?: (summary: CreditCardImportSummary) => void;
	onProgress?: (progress: ImportProgress) => void;
	/** Some file's outcome was not pushed, or the request failed: what `onImported` showed needs a re-read. */
	onUnconfirmed?: () => void;
	password?: string;
	provider: CreditCardImportProvider;
	statementId?: string;
}): Promise<StatementImportBatch> {
	let completed = 0;
	onProgress?.({ completed, total: files.length });
	const parsed = await Promise.allSettled(
		runConcurrently(files, statementParseConcurrency(), async file => {
			try {
				return await parseStatementPdf(file, provider, password);
			} finally {
				onProgress?.({ completed: ++completed, total: files.length });
			}
		}),
	);
	const failure = (file: File, index: number, error: unknown): StatementImportBatch["results"][number] => ({
		error: error instanceof Error ? error.message : "Não foi possível importar a fatura",
		fileName: file.name,
		ignoredCount: 0,
		importId: null,
		index,
		status: "FAILED",
		success: false,
	});
	const ready = inChronologicalOrder(
		files.flatMap((file, index) => {
			const outcome = parsed[index]!;
			return outcome.status === "fulfilled" ? [{ file, index, statement: outcome.value }] : [];
		}),
		({ statement }) => statement.statementDate ?? statement.dueDate,
	);
	let sent: StatementImportBatch["results"] = [];
	let requestError: unknown;
	if (ready.length) {
		const correlationId = crypto.randomUUID();
		const pushed = new Set<number>();
		const stopListening = onImportBatchProgress(correlationId, payload => {
			// No payload means the stream reconnected; the response settles anything lost meanwhile.
			const file = payload as { index: number; summary: CreditCardImportSummary | null } | undefined;
			if (!file || pushed.has(file.index)) return;
			pushed.add(file.index);
			if (file.summary) onImported?.(file.summary);
		});
		// This client applies the pushes itself, so the server's echo of the write must not refetch here.
		expectLocalEcho(correlationId);
		try {
			sent = await postCreditCardImportsParsedBatch({
				body: {
					creditCardId,
					files: ready.map(({ file, statement }) => ({ fileName: file.name, statement })),
					statementId,
				},
				headers: { "x-correlation-id": correlationId },
			}).then(result => result.data.results);
		} catch (error) {
			requestError = error;
		} finally {
			stopListening();
		}
		if (requestError !== undefined || sent.some((_, index) => !pushed.has(index))) onUnconfirmed?.();
	}
	const results = files.map((file, index) => {
		const outcome = parsed[index]!;
		if (outcome.status === "rejected") return failure(file, index, outcome.reason);
		const result = sent[ready.findIndex(item => item.index === index)];
		return result ? { ...result, fileName: file.name, index } : failure(file, index, requestError);
	});
	return { batchId: crypto.randomUUID(), results, status: "COMPLETED" };
}
