import type { CreditCardImportProvider } from "@zaimu/finance/statement-parsing/credit-card-statement";
import {
	parseCreditCardStatementText,
	type ParsedCreditCardStatement,
} from "@zaimu/finance/statement-parsing/credit-card-statement-parser";
import {
	hasGarbledStatementDates,
	hasGarbledStatementRows,
	parseCorruptedMercadoPagoStatement,
} from "@zaimu/finance/statement-parsing/mercado-pago-ocr-decoder";
import { normalizeMercadoPagoText } from "@zaimu/finance/statement-parsing/mercado-pago-text";
import { StatementParseError } from "@zaimu/finance/statement-parsing/statement-parse-error";
import type { PDFParse as PdfParser, TextResult } from "pdf-parse";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { ocrStatementText } from "./ocr-statement-text";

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
 * Some Mercado Pago PDFs embed a wrong character map, so the text layer is shuffled while the page
 * renders fine. Those are read through the rendered page (on this device) and accepted only when the
 * purchases add up to the statement total. The regular parser can "succeed" on such a file by keeping
 * only the rows that happen to be readable, so unreadable dates send it to the OCR before parsing.
 * Statements that parse normally never reach the OCR.
 */
async function parseWithOcrFallback(
	parser: PdfParser,
	{ pages, text }: TextResult,
	provider: CreditCardImportProvider,
) {
	const readable = normalizeMercadoPagoText(text);
	const garbled = provider === "MERCADO_PAGO" && hasGarbledStatementDates(readable);
	if (!garbled)
		try {
			return parseCreditCardStatementText(text, provider);
		} catch (error) {
			if (provider !== "MERCADO_PAGO" || !hasGarbledStatementRows(readable)) throw error;
		}
	// Only the pages that have unreadable rows need the (slow) OCR; the rest is already exact in the text layer.
	const garbledPages = pages
		.filter(page => hasGarbledStatementRows(normalizeMercadoPagoText(page.text)))
		.map(page => page.num);
	return parseCorruptedMercadoPagoStatement(text, await ocrStatementText(parser, garbledPages));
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
		return await parseWithOcrFallback(parser, await parser.getText(), provider);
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
