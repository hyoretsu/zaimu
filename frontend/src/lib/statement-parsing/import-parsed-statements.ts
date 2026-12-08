import type { CreditCardImportProvider } from "@zaimu/finance/statement-parsing/credit-card-statement";
import { type getCreditCardImportsBatchByBatchId, postCreditCardImportsParsedBatch } from "../api";
import type { ImportProgress } from "../api/import-job-progress";
import { parseStatementPdf } from "./parse-statement-pdf";
import { runConcurrently, statementParseConcurrency } from "./run-concurrently";

export type StatementImportBatch = Awaited<ReturnType<typeof getCreditCardImportsBatchByBatchId>>["data"];

/**
 * Parses every PDF on this device in parallel, then sends all the extracted statements in a single
 * request. The server applies them in file order against one copy of the card's book, because each
 * import reconciles against the previous ones, and reports each file on its own: a file that cannot
 * be parsed or imported does not stop the others.
 */
export async function importParsedCreditCardStatements({
	creditCardId,
	files,
	onProgress,
	password,
	provider,
	statementId,
}: {
	creditCardId: string;
	files: File[];
	onProgress?: (progress: ImportProgress) => void;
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
	const ready = files.flatMap((file, index) => {
		const outcome = parsed[index]!;
		return outcome.status === "fulfilled" ? [{ file, index, statement: outcome.value }] : [];
	});
	let sent: StatementImportBatch["results"] = [];
	let requestError: unknown;
	if (ready.length)
		try {
			sent = await postCreditCardImportsParsedBatch({
				body: {
					creditCardId,
					files: ready.map(({ file, statement }) => ({ fileName: file.name, statement })),
					statementId,
				},
			}).then(result => result.data.results);
		} catch (error) {
			requestError = error;
		}
	const results = files.map((file, index) => {
		const outcome = parsed[index]!;
		if (outcome.status === "rejected") return failure(file, index, outcome.reason);
		const result = sent[ready.findIndex(item => item.index === index)];
		return result ? { ...result, fileName: file.name, index } : failure(file, index, requestError);
	});
	return { batchId: crypto.randomUUID(), results, status: "COMPLETED" };
}
