import { t } from "elysia";
import { HttpException } from "~/shared/errors";

/** Stable codes the frontend translates; a rejected extraction never creates a batch. */
export const aiExtractionErrorCodes = [
	"AI_EXTRACTION_EMPTY",
	"AI_EXTRACTION_INVALID_PERIOD",
	"AI_EXTRACTION_INVALID_AMOUNT",
	"AI_EXTRACTION_DATE_OUT_OF_PERIOD",
	"AI_EXTRACTION_DUPLICATE_ITEMS",
	"AI_EXTRACTION_TOTAL_MISMATCH",
] as const;
export type AiExtractionErrorCode = (typeof aiExtractionErrorCodes)[number];

export class AiExtractionRejectedError extends HttpException {
	constructor(readonly code: AiExtractionErrorCode) {
		super(code, 422);
		this.name = "AiExtractionRejectedError";
	}
}

/** Equivalent to a bank statement import item; money is always integer cents. */
export const AiExtractedStatement = t.Object({
	closingBalanceCents: t.Integer(),
	items: t.Array(
		t.Object({
			amountCents: t.Integer({ minimum: 1 }),
			date: t.String(),
			description: t.String({ maxLength: 1000 }),
			reference: t.Optional(t.String({ maxLength: 200 })),
			type: t.Union([t.Literal("INCOME"), t.Literal("EXPENSE")]),
		}),
		{ maxItems: 1000 },
	),
	openingBalanceCents: t.Integer(),
	periodEnd: t.String(),
	periodStart: t.String(),
});
export type AiExtractedStatement = typeof AiExtractedStatement.static;

export interface VerifiedExtraction {
	periodEnd: string;
	periodStart: string;
	transactions: { amount: number; date: string; description: string; type: "EXPENSE" | "INCOME" }[];
}

const isIsoDate = (value: string) =>
	/^\d{4}-\d{2}-\d{2}$/u.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

const normalize = (value: string) =>
	value.normalize("NFKC").toLocaleLowerCase("pt-BR").replace(/\s+/gu, " ").trim();

/**
 * Deterministic check of what the model read: dates valid and inside the declared period, integer cents,
 * no duplicates, and opening balance + incomes - expenses == closing balance declared by the document.
 * Never trusts the model for arithmetic.
 */
export function verifyAiExtraction(extracted: AiExtractedStatement): VerifiedExtraction {
	if (extracted.items.length === 0) throw new AiExtractionRejectedError("AI_EXTRACTION_EMPTY");
	const { periodEnd, periodStart } = extracted;
	if (!isIsoDate(periodStart) || !isIsoDate(periodEnd) || periodStart > periodEnd)
		throw new AiExtractionRejectedError("AI_EXTRACTION_INVALID_PERIOD");
	if (
		!Number.isSafeInteger(extracted.openingBalanceCents) ||
		!Number.isSafeInteger(extracted.closingBalanceCents)
	)
		throw new AiExtractionRejectedError("AI_EXTRACTION_INVALID_AMOUNT");

	const seen = new Set<string>();
	let net = 0;
	for (const item of extracted.items) {
		if (!Number.isSafeInteger(item.amountCents) || item.amountCents <= 0 || !normalize(item.description))
			throw new AiExtractionRejectedError("AI_EXTRACTION_INVALID_AMOUNT");
		if (!isIsoDate(item.date) || item.date < periodStart || item.date > periodEnd)
			throw new AiExtractionRejectedError("AI_EXTRACTION_DATE_OUT_OF_PERIOD");
		const key = item.reference?.trim()
			? `ref|${item.reference.trim()}`
			: [item.date, item.type, item.amountCents, normalize(item.description)].join("|");
		if (seen.has(key)) throw new AiExtractionRejectedError("AI_EXTRACTION_DUPLICATE_ITEMS");
		seen.add(key);
		net += item.type === "INCOME" ? item.amountCents : -item.amountCents;
		if (!Number.isSafeInteger(net)) throw new AiExtractionRejectedError("AI_EXTRACTION_INVALID_AMOUNT");
	}
	if (extracted.openingBalanceCents + net !== extracted.closingBalanceCents)
		throw new AiExtractionRejectedError("AI_EXTRACTION_TOTAL_MISMATCH");

	return {
		periodEnd,
		periodStart,
		transactions: extracted.items.map(item => ({
			amount: item.amountCents / 100,
			date: item.date,
			description: item.description.trim().slice(0, 1000),
			type: item.type,
		})),
	};
}
