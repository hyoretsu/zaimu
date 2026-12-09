import { t } from "elysia";

export const ASSISTANT_MAX_MESSAGES = 20;
export const ASSISTANT_MAX_MESSAGE_CHARS = 2000;

export const AskAssistantDTO = t.Object({
	messages: t.Array(
		t.Object({
			content: t.String({ maxLength: ASSISTANT_MAX_MESSAGE_CHARS, minLength: 1 }),
			role: t.Union([t.Literal("user"), t.Literal("assistant")]),
		}),
		{ maxItems: ASSISTANT_MAX_MESSAGES, minItems: 1 },
	),
});
export type AskAssistantDTO = typeof AskAssistantDTO.static;

export const AssistantCitation = t.Object({
	args: t.Unknown(),
	route: t.String(),
	tool: t.String(),
});

export const AskAssistantReturn = t.Object({
	citations: t.Array(AssistantCitation),
	text: t.String(),
});
export type AskAssistantReturn = typeof AskAssistantReturn.static;
