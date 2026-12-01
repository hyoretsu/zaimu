import { expect, test } from "@playwright/test";

/** Minimal single-page PDF whose text layer is the given lines, one per row. */
function pdfWithLines(lines: string[]) {
	const escape = (line: string) => line.replace(/[\\()]/g, "\\$&");
	const stream = `BT /F1 10 Tf 12 TL 40 800 Td ${lines.map(line => `(${escape(line)}) Tj T*`).join(" ")} ET`;
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
	];
	let body = "%PDF-1.4\n";
	const offsets = objects.map((object, index) => {
		const offset = body.length;
		body += `${index + 1} 0 obj\n${object}\nendobj\n`;
		return offset;
	});
	const xref = body.length;
	body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
	body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
	return Buffer.from(body, "latin1");
}

/**
 * Page whose second font maps its codes to the wrong characters (a per-document shuffle in the text layer
 * only), like the broken Mercado Pago PDFs: the page renders correctly, but text extraction reads glyph noise.
 */
function pdfWithBrokenFont(plain: string[], broken: string[]) {
	const alphabet = [..."0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz$*"];
	const shuffle = new Map(
		alphabet.map((char, index) => [char, alphabet[(index * 7 + 11) % alphabet.length]!]),
	);
	const hex = (char: string) => char.charCodeAt(0).toString(16).padStart(4, "0");
	const toUnicode = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <00> <FF> endcodespacerange ${alphabet.length} beginbfchar ${alphabet.map(char => `<${char.charCodeAt(0).toString(16).padStart(2, "0")}> <${hex(shuffle.get(char)!)}>`).join(" ")} endbfchar endcmap CMapName currentdict /CMap defineresource pop end end`;
	const escape = (line: string) => line.replace(/[\\()]/g, "\\$&");
	const stream = `BT /F1 14 Tf 20 TL 40 800 Td ${plain.map(line => `(${escape(line)}) Tj T*`).join(" ")} /F2 14 Tf ${broken.map(line => `(${escape(line)}) Tj T*`).join(" ")} ET`;
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>",
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding /ToUnicode 7 0 R >>",
		`<< /Length ${toUnicode.length} >>\nstream\n${toUnicode}\nendstream`,
	];
	let body = "%PDF-1.4\n";
	const offsets = objects.map((object, index) => {
		const offset = body.length;
		body += `${index + 1} 0 obj\n${object}\nendobj\n`;
		return offset;
	});
	const xref = body.length;
	body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
	body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
	return { buffer: Buffer.from(body, "latin1"), shuffle };
}

const nubank = [
	"Data de vencimento: 24 AGO 2026",
	"Período vigente: 17 JUL a 17 AGO",
	"TRANSAÇÕES DE 17 JUL A 17 AGO",
	"17 JUL Amazon BR VI - NuPay - Parcela 5/6 R$ 30,66",
	"29 JUL •••• 9413 Lojas Americanas - Parcela 1/4 R$ 20,65",
];

test("parses several statement PDFs on the device without any upload", async ({ page, baseURL }) => {
	const outbound: string[] = [];
	await page.route("**/*", route => {
		const request = route.request();
		if (new URL(request.url()).origin !== baseURL) return route.abort();
		if (request.method() !== "GET") outbound.push(`${request.method()} ${request.url()}`);
		return route.continue();
	});
	await page.goto("/tests/browser/fixtures/statement-parsing.html");
	await page.locator('input[type="file"]').setInputFiles([
		{ buffer: pdfWithLines(nubank), mimeType: "application/pdf", name: "a.pdf" },
		{ buffer: pdfWithLines(nubank.slice(0, 4)), mimeType: "application/pdf", name: "b.pdf" },
		{ buffer: Buffer.from("not a pdf"), mimeType: "application/pdf", name: "c.pdf" },
	]);
	await expect(page.locator("#output")).not.toBeEmpty();
	const results = JSON.parse((await page.locator("#output").textContent())!);
	expect(results[0]).toEqual({ amounts: [30.66, 20.65], dueDate: "2026-08-24", purchases: 2 });
	expect(results[1]).toEqual({ amounts: [30.66], dueDate: "2026-08-24", purchases: 1 });
	expect(results[2]).toEqual({ error: "Envie um PDF válido" });
	expect(outbound).toEqual([]);
});

test("reads a Mercado Pago PDF whose text layer is shuffled by OCR-ing the page, on the device", async ({
	page,
	baseURL,
}) => {
	const outbound: string[] = [];
	await page.route("**/*", route => {
		const request = route.request();
		if (new URL(request.url()).origin !== baseURL) return route.abort();
		if (request.method() !== "GET") outbound.push(`${request.method()} ${request.url()}`);
		return route.continue();
	});
	const rows = [
		"30/04 Compra em EC *INPOWER Parcela 1 de 18 R$ 119,54",
		"30/04 Compra em MP*EBANX Parcela 1 de 12 R$ 41,89",
		"01/05 Compra em MERCADOLIVRE*4PRODUTOS Parcela 1 de 12 R$ 3,50",
		"01/05 Compra em MP*LOJA Parcela 2 de 12 R$ 7,00",
		"Total R$ 171,93",
	];
	const { buffer, shuffle } = pdfWithBrokenFont(
		["Vence em 20/05/2024", "Cartão Visa 1234", "Detalhes de consumo"],
		rows,
	);
	await page.goto("/tests/browser/fixtures/statement-parsing.html?provider=MERCADO_PAGO");
	await page
		.locator('input[type="file"]')
		.setInputFiles([{ buffer, mimeType: "application/pdf", name: "mp.pdf" }]);
	await expect(page.locator("#output")).not.toBeEmpty();
	const [result] = JSON.parse((await page.locator("#output").textContent())!);
	expect(shuffle.get("3")).not.toBe("3");
	expect(result).toEqual({ amounts: [119.54, 41.89, 3.5, 7], dueDate: "2024-05-20", purchases: 4 });
	expect(outbound).toEqual([]);
});
