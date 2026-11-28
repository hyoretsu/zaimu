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
	expect(results[0]).toEqual({ dueDate: "2026-08-24", purchases: 2 });
	expect(results[1]).toEqual({ dueDate: "2026-08-24", purchases: 1 });
	expect(results[2]).toEqual({ error: "Envie um PDF válido" });
	expect(outbound).toEqual([]);
});
