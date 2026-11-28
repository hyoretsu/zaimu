import type { CreditCardImportProvider } from "@zaimu/finance/statement-parsing/credit-card-statement";
import {
	parseCreditCardStatementText,
	type ParsedCreditCardStatement,
} from "@zaimu/finance/statement-parsing/credit-card-statement-parser";
import { StatementParseError } from "@zaimu/finance/statement-parsing/statement-parse-error";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

let parserModule: Promise<typeof import("pdf-parse")> | undefined;

/** Loaded on first import only; the worker is bundled and served from this origin, so it works offline. */
function loadPdfParser() {
	parserModule ??= import("pdf-parse")
		.then(module => {
			module.PDFParse.setWorker(pdfWorkerUrl);
			return module;
		})
		.catch(error => {
			parserModule = undefined;
			throw error;
		});
	return parserModule;
}

/**
 * Reads a statement PDF entirely on this device. PDF.js decodes each document in its own worker,
 * so several files can be parsed in parallel without blocking the UI, and the file never leaves the browser.
 */
export async function parseStatementPdf(
	file: File,
	provider: CreditCardImportProvider,
	password?: string,
): Promise<ParsedCreditCardStatement> {
	if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf"))
		throw new Error("Envie um arquivo PDF");
	const bytes = new Uint8Array(await file.arrayBuffer());
	if (bytes.length < 5 || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-")
		throw new Error("Envie um PDF válido");
	const { PDFParse } = await loadPdfParser();
	const parser = new PDFParse({ data: bytes, password });
	try {
		const { text } = await parser.getText();
		return parseCreditCardStatementText(text, provider);
	} catch (error) {
		if (error instanceof StatementParseError) throw error;
		if (error instanceof Error && /password|senha/iu.test(error.message))
			throw new Error("Informe a senha correta do PDF", { cause: error });
		throw new Error(error instanceof Error ? error.message : "Não foi possível ler a fatura", {
			cause: error,
		});
	} finally {
		await parser.destroy();
	}
}
