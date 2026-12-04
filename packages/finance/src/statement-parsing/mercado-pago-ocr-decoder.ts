import { parseCreditCardStatementText, type ParsedCreditCardStatement } from "./credit-card-statement-parser";
import { isMercadoPagoCreditLabel } from "./mercado-pago-credit-card";
import { statementMoney } from "./statement-money";
import { StatementParseError } from "./statement-parse-error";

/**
 * Some Mercado Pago PDFs embed the regular font with a wrong character map, so every text extractor
 * reads shuffled glyphs (`óarcela`, `$.` instead of `R$`, `30/04` as `P0/04`). The shuffle is a
 * different permutation per document, but the rendered page is correct. The page is OCR-ed and used
 * only as a teacher: lines both extractions produced vote for the character each glyph stands for,
 * and the extracted text (whose digits are exact, unlike OCR digits) is decoded with that map. The
 * result is accepted only when the decoded purchases add up to the printed statement total.
 */

const lineSplit = /\r?\n/u;
const minimumLineLength = 6;
const plainRow = /^\d{2}\/\d{2}\s.+\sR\$\s[\d.]+,\d{2}$/u;
const rowLike = /^\S{2}\/\S{2}\s.+\s\S+,\S{2}$/u;
const totalLine = /^Total R\$ ([\d.]+,\d{2})$/mu;

// PDF.js separates columns with tabs and runs of spaces while OCR uses single spaces; the alignment and
// the row shapes compare whitespace one-to-one, so both are reduced to single spaces first.
const squeeze = (text: string) => text.replace(/[^\S\r\n]+/gu, " ");

const lines = (text: string) =>
	squeeze(text)
		.split(lineSplit)
		.map(line => line.trim());

/** True when the text still has transaction-like rows whose date or amount is not readable. */
export function hasGarbledStatementRows(text: string) {
	return lines(text).some(line => rowLike.test(line) && !plainRow.test(line));
}

/**
 * True when a transaction-like row has a date made of anything but digits. The regular parser may still "succeed" on
 * such a statement, silently keeping only the rows it can read, so this is the signal to go to the OCR first.
 */
export function hasGarbledStatementDates(text: string) {
	return lines(text).some(line => rowLike.test(line) && !/^\d{2}\/\d{2}\s/u.test(line));
}

const sameSpacing = (garbled: string, ocr: string) =>
	garbled.length === ocr.length &&
	[...garbled].every((char, index) => /\s/u.test(char) === /\s/u.test(ocr[index]!));

/**
 * Pairs garbled lines with OCR lines in reading order (a monotone alignment, so repeated or similar
 * rows cannot cross-match). A pair needs the same length and the same word gaps; unshuffled characters
 * ("/", ",", some digits) break ties in favour of the closer line.
 */
function alignLines(garbled: string[], ocr: string[]) {
	const score = (left: string, right: string) =>
		sameSpacing(left, right)
			? 1 + [...left].filter((char, index) => char === right[index]).length / left.length
			: undefined;
	const table = Array.from({ length: garbled.length + 1 }, () => new Array<number>(ocr.length + 1).fill(0));
	for (let row = 1; row <= garbled.length; row++)
		for (let column = 1; column <= ocr.length; column++) {
			const paired = score(garbled[row - 1]!, ocr[column - 1]!);
			table[row]![column] = Math.max(
				table[row - 1]![column]!,
				table[row]![column - 1]!,
				paired === undefined ? 0 : table[row - 1]![column - 1]! + paired,
			);
		}
	const pairs: [string, string][] = [];
	for (let row = garbled.length, column = ocr.length; row > 0 && column > 0;) {
		const paired = score(garbled[row - 1]!, ocr[column - 1]!);
		if (paired !== undefined && table[row]![column] === table[row - 1]![column - 1]! + paired) {
			pairs.push([garbled[row - 1]!, ocr[column - 1]!]);
			row--;
			column--;
		} else if (table[row]![column] === table[row - 1]![column]) row--;
		else column--;
	}
	return pairs;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/**
 * Letters that only occur in rows the OCR misread elsewhere (noise before the date, "/" for ",") never
 * get a vote from the line alignment. The merchant name of such a row is still searched inside the OCR
 * text with the unknown glyphs as wildcards; a glyph is taken only when every hit agrees on one non-digit.
 */
function learnFromDescriptions(garbledLines: string[], ocrLines: string[], map: Map<string, string>) {
	for (const line of garbledLines) {
		if (!rowLike.test(line)) continue;
		// Date and "$4 amount" are dropped; the description ends where "Parcela" starts (when present).
		const tokens = line.split(/\s+/u).slice(1, -2);
		const parcela = tokens.indexOf("Parcela");
		const description = (parcela === -1 ? tokens : tokens.slice(0, parcela)).join(" ");
		const unknown = [...description].filter(char => !/\s/u.test(char) && !map.has(char));
		if (unknown.length === 0) continue;
		const pattern = [...description]
			.map(char => (/\s/u.test(char) ? "\\s" : map.has(char) ? escapeRegExp(map.get(char)!) : "(.)"))
			.join("");
		const found = new Map<string, Set<string>>();
		for (const ocrLine of ocrLines)
			for (const match of ocrLine.matchAll(new RegExp(pattern, "gu")))
				unknown.forEach((glyph, index) => {
					const chars = found.get(glyph) ?? new Set<string>();
					chars.add(match[index + 1]!);
					found.set(glyph, chars);
				});
		for (const [glyph, chars] of found) {
			const [only] = chars;
			if (chars.size === 1 && !/\d/u.test(only!)) map.set(glyph, only!);
		}
	}
}

/** Learns which character each garbled glyph stands for from the lines both extractions produced. */
export function learnGlyphMap(garbledText: string, ocrText: string) {
	const ocrLines = lines(ocrText).filter(line => line.length >= minimumLineLength);
	const readable = new Set(ocrLines);
	// Lines the extractor already read correctly (bold font) are also in the OCR text and teach nothing.
	const garbledLines = lines(garbledText).filter(
		line => line.length >= minimumLineLength && !readable.has(line),
	);
	const votes = new Map<string, Map<string, number>>();
	for (const [line, reference] of alignLines(garbledLines, ocrLines))
		[...line].forEach((glyph, index) => {
			if (/\s/u.test(glyph)) return;
			const counts = votes.get(glyph) ?? new Map<string, number>();
			counts.set(reference[index]!, (counts.get(reference[index]!) ?? 0) + 1);
			votes.set(glyph, counts);
		});
	const map = new Map<string, string>();
	for (const [glyph, counts] of votes) {
		const [first, second] = [...counts].sort((left, right) => right[1] - left[1]);
		// A clear winner only; digits feed money, so they need two agreeing sightings.
		if (!first || (second && second[1] * 2 > first[1])) continue;
		if (/\d/u.test(first[0]) && first[1] < 2) continue;
		map.set(glyph, first[0]);
	}
	learnFromDescriptions(garbledLines, ocrLines, map);
	return map;
}

/** Without a placeholder an unknown glyph rejects the line; with one it is kept as that character. */
function decodeLine(line: string, map: ReadonlyMap<string, string>, placeholder?: string) {
	let decoded = "";
	for (const char of line) {
		if (/\s/u.test(char)) decoded += char;
		else {
			const plain = map.get(char) ?? placeholder;
			if (plain === undefined) return undefined;
			decoded += plain;
		}
	}
	return decoded;
}

// A glyph that only occurs in a merchant name the OCR misread cannot be learned. The row stays usable
// when everything else (date, installments, amount) decodes: those are checked by the row shape and
// the statement total, and the merchant keeps a "?" the user can fix while reviewing the import.
const unknownGlyph = "?";

/** Rewrites the garbled rows of the extracted text; lines the extractor already read correctly stay as they are. */
export function decodeMercadoPagoText(garbledText: string, ocrText: string) {
	const map = learnGlyphMap(garbledText, ocrText);
	return squeeze(garbledText)
		.split(lineSplit)
		.map(raw => {
			const line = raw.trim();
			if (!rowLike.test(line)) {
				// The total may be set in the broken font too; take it only when it decodes to exactly its shape.
				if (totalLine.test(line) || line.length < minimumLineLength) return raw;
				const decodedTotal = decodeLine(line, map);
				return decodedTotal && totalLine.test(decodedTotal) ? decodedTotal : raw;
			}
			if (plainRow.test(line)) return raw;
			const decoded = decodeLine(line, map, unknownGlyph);
			if (decoded === undefined || !plainRow.test(decoded))
				throw new StatementParseError(
					"O PDF tem texto corrompido e uma compra não pôde ser decodificada com segurança",
				);
			return decoded;
		})
		.join("\n");
}

const cardSectionStart = /Cartão\s+(?:Visa|Mastercard)/iu;
const cardSectionEnd = /Parcele a fatura/iu;
const cardRow = /^\d{2}\/\d{2}\s+(.+?)\s+R\$ ([\d.]+,\d{2})$/gmu;

const cents = (amount: string) => Math.round(statementMoney(amount) * 100);

const paymentLabel = /^pagamento\b/iu;

/**
 * Net of the card rows (credits count negative), and the payments listed on the statement. The printed
 * "Total" is the net minus the payments made toward this same invoice, so it may match with any of them removed.
 */
function cardRowsCents(decoded: string) {
	const start = decoded.search(cardSectionStart);
	if (start < 0) return undefined;
	const end = decoded.search(cardSectionEnd);
	const section = decoded.slice(start, end < start ? undefined : end);
	const payments = [...decoded.slice(0, start).matchAll(cardRow)]
		.filter(match => paymentLabel.test(match[1]!))
		.map(match => cents(match[2]!));
	const net = [...section.matchAll(cardRow)]
		.filter(match => !paymentLabel.test(match[1]!))
		.reduce((sum, match) => sum + (isMercadoPagoCreditLabel(match[1]!) ? -1 : 1) * cents(match[2]!), 0);
	return { net, payments };
}

const maximumPayments = 8;

/** True when the net matches a printed total, optionally after removing some of the invoice's payments. */
function matchesPrintedTotal(rows: NonNullable<ReturnType<typeof cardRowsCents>>, printedTotals: number[]) {
	const payments = rows.payments.slice(0, maximumPayments);
	for (let mask = 0; mask < 1 << payments.length; mask++) {
		const paid = payments.reduce((sum, value, index) => sum + (mask & (1 << index) ? value : 0), 0);
		if (printedTotals.includes(rows.net - paid)) return true;
	}
	return false;
}

/**
 * Decodes a corrupted statement and accepts it only if the decoded card purchases add up to a total the
 * statement prints. The first "Total" is the amount to pay (after payments and credits), the one under the
 * cards is the purchases' own sum; either proves every decoded digit. Installments the parser later groups
 * (anticipated ones) do not reduce this sum, so the check runs on the decoded rows, not on the grouped result.
 */
export function parseCorruptedMercadoPagoStatement(
	garbledText: string,
	ocrText: string,
): ParsedCreditCardStatement {
	const decoded = decodeMercadoPagoText(garbledText, ocrText);
	const printedTotals = [...decoded.matchAll(/^Total R\$ ([\d.]+,\d{2})$/gmu)].map(match =>
		cents(match[1]!),
	);
	if (!printedTotals.length)
		throw new StatementParseError("O PDF tem texto corrompido e o total da fatura não foi lido");
	const statement = parseCreditCardStatementText(decoded, "MERCADO_PAGO");
	const rows = cardRowsCents(decoded);
	if (rows === undefined || !matchesPrintedTotal(rows, printedTotals))
		throw new StatementParseError(
			"O PDF tem texto corrompido e as compras decodificadas não batem com o total da fatura",
		);
	return statement;
}
