import type { CreditCardImportProvider } from "@zaimu/finance/statement-parsing/credit-card-statement";
import { parseCreditCardStatementText } from "@zaimu/finance/statement-parsing/credit-card-statement-parser";
import { StatementParseError } from "@zaimu/finance/statement-parsing/statement-parse-error";
import { HttpException } from "~/shared/errors";
import { loadPdfParser } from "~/shared/pdf-worker";

/** Server-side fallback for queued PDF uploads; the web client parses locally and sends the result instead. */
export async function parseCreditCardStatementPdf(
	data: ArrayBuffer,
	provider: CreditCardImportProvider,
	password?: string,
) {
	const { PDFParse } = await loadPdfParser();
	const parser = new PDFParse({ data: new Uint8Array(data), password });
	try {
		const { text } = await parser.getText();
		return parseCreditCardStatementText(text, provider);
	} catch (error) {
		if (error instanceof HttpException) throw error;
		if (error instanceof StatementParseError) throw new HttpException(error.message, 400);
		if (error instanceof Error && /password|senha/iu.test(error.message))
			throw new HttpException("Informe a senha correta do PDF", 400);
		throw new HttpException(
			error instanceof Error ? error.message : "Não foi possível ler a fatura",
			400,
		);
	} finally {
		await parser.destroy();
	}
}
