import type { CreditCardImportProvider } from "@zaimu/finance/statement-parsing/credit-card-statement";
import { type getCreditCardImportsBatchByBatchId, postCreditCardImportsParsed } from "../api";
import type { ImportProgress } from "../api/import-job-progress";
import { parseStatementPdf } from "./parse-statement-pdf";
import { runConcurrently, statementParseConcurrency } from "./run-concurrently";

export type StatementImportBatch = Awaited<ReturnType<typeof getCreditCardImportsBatchByBatchId>>["data"];

/**
 * Parses every PDF on this device in parallel, then sends only the extracted purchases.
 * Uploads stay sequential and in file order because each import reconciles against the previous
 * ones, but they overlap with the parsing of later files, so the pool never waits for the network.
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
	const parsed = runConcurrently(files, statementParseConcurrency(), file =>
		parseStatementPdf(file, provider, password),
	);
	// A rejection is consumed by the ordered loop below; this keeps it from surfacing as unhandled meanwhile.
	for (const promise of parsed) promise.catch(() => {});
	onProgress?.({ completed, total: files.length });
	const results: StatementImportBatch["results"] = [];
	for (const [index, file] of files.entries()) {
		try {
			const statement = await parsed[index]!;
			const { creditCardImport, ignoredCount } = await postCreditCardImportsParsed({
				body: { creditCardId, fileName: file.name, statement, statementId },
			}).then(result => result.data);
			results.push({
				error: null,
				fileName: file.name,
				ignoredCount,
				importId: creditCardImport?.id ?? null,
				index,
				status: "SUCCEEDED",
				success: true,
			});
		} catch (error) {
			results.push({
				error: error instanceof Error ? error.message : "Não foi possível importar a fatura",
				fileName: file.name,
				ignoredCount: 0,
				importId: null,
				index,
				status: "FAILED",
				success: false,
			});
		}
		onProgress?.({ completed: ++completed, total: files.length });
	}
	return { batchId: crypto.randomUUID(), results, status: "COMPLETED" };
}
