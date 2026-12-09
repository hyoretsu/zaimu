import { type Static, t } from "elysia";

export const AiTask = t.Union([
	t.Literal("TAG_SUGGESTION"),
	t.Literal("MERCHANT_NORMALIZATION"),
	t.Literal("ENTRY_PARSING"),
	t.Literal("PDF_EXTRACTION"),
	t.Literal("ASSISTANT"),
]);
export type AiTask = Static<typeof AiTask>;

export const aiTasks: readonly AiTask[] = [
	"TAG_SUGGESTION",
	"MERCHANT_NORMALIZATION",
	"ENTRY_PARSING",
	"PDF_EXTRACTION",
	"ASSISTANT",
];
