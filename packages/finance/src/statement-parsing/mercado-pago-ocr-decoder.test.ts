import { describe, expect, test } from "bun:test";
import {
	hasGarbledStatementDates,
	hasGarbledStatementRows,
	learnGlyphMap,
	parseCorruptedMercadoPagoStatement,
} from "./mercado-pago-ocr-decoder";

const plainRows = [
	"30/04 Compra em EC *INPOWER Parcela 1 de 18 R$ 119,54",
	"30/04 Compra em MP*EBANX Parcela 1 de 12 R$ 41,89",
	"30/04 Compra em EC *MERCADOLIVRE Parcela 1 de 18 R$ 491,11",
	"30/04 Compra em MP*EBANX Parcela 1 de 12 R$ 41,89",
	"01/05 Compra em MERCADOLIVRE*4PRODUTOS Parcela 1 de 12 R$ 3,50",
	"01/05 Compra em MERCADOLIVRE*4PRODUTOS Parcela 1 de 5 R$ 12,76",
];
const total = "Total R$ 710,69";
const header = ["Vencimento: 20/05/2024", "Vence em", "20/05/2024", "Cartão Visa [************3728]"];

// A per-document permutation like the broken PDFs: digits, letters and R$ are shuffled, separators are not.
const alphabet = [..."0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzçõã$*"];
// Fixed-step rotation: a stable permutation, so no two characters share a glyph.
const cipher = new Map(alphabet.map((char, index) => [char, alphabet[(index * 7 + 11) % alphabet.length]!]));
const garbleRow = (line: string) => [...line].map(char => cipher.get(char) ?? char).join("");
// Running text in the same broken font gives every digit more than one sighting.
const support = "Pagar 3/7 em 23,27 e 37/73 de 2024 ate 18/16 R$ 8,97";

describe("Mercado Pago PDFs with a broken character map", () => {
	const garbledText = [...header, ...plainRows.map(garbleRow), garbleRow(support), garbleRow(total)].join(
		"\n",
	);
	const ocrText = [...header, ...plainRows, support, total].join("\n");

	test("detects rows the extractor could not read", () => {
		expect(hasGarbledStatementRows(garbledText)).toBe(true);
		expect(hasGarbledStatementRows(ocrText)).toBe(false);
	});

	test("flags unreadable dates but not signed amounts on readable rows", () => {
		expect(hasGarbledStatementDates(garbledText)).toBe(true);
		expect(hasGarbledStatementDates(ocrText)).toBe(false);
		expect(hasGarbledStatementDates("09/01 Estorno R$ -5,00")).toBe(false);
	});

	test("learns the glyph map from OCR and decodes exactly, even with an OCR slip in a digit", () => {
		const noisyOcr = ocrText.replace("R$ 41,89", "R$ 41.89");
		const map = learnGlyphMap(garbledText, noisyOcr);
		expect(map.get(cipher.get("8")!)).toBe("8");
		const statement = parseCorruptedMercadoPagoStatement(garbledText, noisyOcr);
		expect(statement.dueDate).toBe("2024-05-20");
		expect(
			statement.purchases.map(purchase => [purchase.description, purchase.installmentAmount]),
		).toEqual([
			["EC *INPOWER", 119.54],
			["MP*EBANX", 41.89],
			["EC *MERCADOLIVRE", 491.11],
			["MP*EBANX", 41.89],
			["MERCADOLIVRE*4PRODUTOS", 3.5],
			["MERCADOLIVRE*4PRODUTOS", 12.76],
		]);
	});

	test("rejects a decoded statement whose purchases do not add up to the total", () => {
		const wrongTotal = [
			...header,
			...plainRows.map(garbleRow),
			garbleRow(support),
			garbleRow("Total R$ 710,68"),
		];
		expect(() =>
			parseCorruptedMercadoPagoStatement(
				wrongTotal.join("\n"),
				[...header, ...plainRows, support, "Total R$ 710,68"].join("\n"),
			),
		).toThrow("não batem com o total");
	});

	test("rejects the file when a purchase cannot be decoded", () => {
		expect(() => parseCorruptedMercadoPagoStatement(garbledText, "")).toThrow(
			"não pôde ser decodificada",
		);
	});

	test("keeps a row whose merchant has a glyph the OCR never showed, marking it with a question mark", () => {
		const row = "11/11 Compra em KMART Parcela 3 de 12 R$ 32,14";
		const rows = [...plainRows, row];
		const sum = "Total R$ 742,83";
		const statement = parseCorruptedMercadoPagoStatement(
			[...header, ...rows.map(garbleRow), garbleRow(support), garbleRow(sum)].join("\n"),
			[...header, ...plainRows, support, sum].join("\n"),
		);
		expect(statement.purchases.at(-1)).toMatchObject({ description: "?MART", installmentAmount: 32.14 });
	});

	test("learns a glyph that only appears in a row the OCR misread", () => {
		const row = "11/11 DL *Alipay Alipay Bras Parcela 3 de 12 R$ 32,14";
		const noisyRow = "ETA DL *Alipay Alipay Bras Parcela 3 de 12 R$ 32/14";
		const map = learnGlyphMap(
			[...header, ...plainRows.map(garbleRow), garbleRow(row), garbleRow(support)].join("\n"),
			[...header, ...plainRows, noisyRow, support].join("\n"),
		);
		expect(map.get(cipher.get("y")!)).toBe("y");
	});

	test("decodes text whose columns PDF.js separated with tabs and extra spaces", () => {
		const spaced = (line: string) => line.replace(/ (\S+ \S+)$/u, "  \t$1");
		const tabbed = [
			...header,
			...plainRows.map(row => spaced(garbleRow(row))),
			garbleRow(support),
			garbleRow(total).replace(/^(\S+) /u, "$1 \t"),
		];
		const statement = parseCorruptedMercadoPagoStatement(tabbed.join("\n"), ocrText);
		expect(statement.purchases).toHaveLength(plainRows.length);
	});

	test("accepts a statement whose first total is the amount to pay after a payment", () => {
		const payment = "16/01 Pagamento da fatura de janeiro/2025 R$ 110,69";
		const topTotal = "Total R$ 600,00";
		const garbled = [
			"Total a pagar",
			garbleRow(topTotal),
			...header.slice(0, 3),
			garbleRow(payment),
			header[3]!,
			...plainRows.map(garbleRow),
			garbleRow(support),
			garbleRow(total),
		];
		const ocr = [
			"Total a pagar",
			topTotal,
			...header.slice(0, 3),
			payment,
			header[3]!,
			...plainRows,
			support,
			total,
		];
		expect(parseCorruptedMercadoPagoStatement(garbled.join("\n"), ocr.join("\n")).purchases).toHaveLength(
			plainRows.length,
		);
	});

	test("leaves correctly extracted statements alone", () => {
		expect(hasGarbledStatementRows([...header, ...plainRows, total].join("\n"))).toBe(false);
	});

	test("accepts a total that also discounts a partial payment, with credits counted as credits", () => {
		const payment = "12/01 Pagamento da fatura de janeiro/2025 R$ 30,00";
		const credits = [
			"23/12 Crédito concedido R$ 33,31",
			"26/12 Reversão de IOF por compras fora do país R$ 1,46",
		];
		const rows = [...plainRows, ...credits];
		// 119,54 + 41,89 + 491,11 + 41,89 + 3,50 + 12,76 = 710,69; minus credits 34,77 and the payment 30,00.
		const printed = "Total R$ 645,92";
		const garbled = [payment, ...header, ...rows.map(garbleRow), garbleRow(support), garbleRow(printed)];
		const statement = parseCorruptedMercadoPagoStatement(
			garbled.join("\n"),
			[payment, ...header, ...rows, support, printed].join("\n"),
		);
		expect(
			statement.purchases
				.filter(purchase => purchase.installmentAmount < 0)
				.map(purchase => purchase.description),
		).toEqual(["Crédito concedido", "Reversão de IOF por compras fora do país"]);
	});
});
