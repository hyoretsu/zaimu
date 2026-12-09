import type { Static, TSchema } from "@sinclair/typebox";
import { HttpException } from "~/shared/errors";
import type { AiTask } from "./ai-tasks";

/** `fast` -> AI_MODEL_FAST, `smart` -> AI_MODEL_SMART. */
export type LlmTier = "fast" | "smart";

export interface LlmUsage {
	inputTokens: number;
	model: string;
	outputTokens: number;
}

export type LlmContentPart =
	| { text: string; type: "text" }
	| { dataUrl: string; type: "image" }
	| { dataBase64: string; filename: string; type: "pdf" };

export interface LlmMessage {
	content: string | LlmContentPart[];
	role: "assistant" | "user";
}

/** Read-only tool: the handler is supplied by the caller and runs in-process. */
export interface LlmTool {
	description: string;
	handler: (args: unknown) => Promise<unknown>;
	name: string;
	parameters: TSchema;
}

export interface LlmToolTrace {
	arguments: unknown;
	name: string;
	output: unknown;
}

export interface GenerateObjectRequest<S extends TSchema = TSchema> {
	input: string | LlmContentPart[];
	maxOutputTokens: number;
	schema: S;
	signal?: AbortSignal;
	system: string;
	task: AiTask;
	tier: LlmTier;
}

export interface RunToolsRequest {
	maxSteps: number;
	messages: LlmMessage[];
	signal?: AbortSignal;
	system: string;
	task: AiTask;
	tier: LlmTier;
	tools: LlmTool[];
}

export interface LlmProvider {
	generateObject<S extends TSchema>(
		req: GenerateObjectRequest<S>,
	): Promise<{ data: Static<S>; usage: LlmUsage }>;
	/** Model configured for the tier (used to record usage even when a call fails). */
	modelFor(tier: LlmTier): string;
	readonly name: string;
	runTools(req: RunToolsRequest): Promise<{ text: string; toolCalls: LlmToolTrace[]; usage: LlmUsage }>;
}

/** Stable codes the frontend translates (never render the raw code). */
export const aiErrorCodes = [
	"AI_UNAVAILABLE",
	"AI_CONSENT_REQUIRED",
	"AI_QUOTA_EXCEEDED",
	"AI_INVALID_OUTPUT",
] as const;
export type AiErrorCode = (typeof aiErrorCodes)[number];

abstract class AiError extends HttpException {
	abstract readonly code: AiErrorCode;
	constructor(code: AiErrorCode, status: number) {
		super(code, status);
		this.name = this.constructor.name;
	}
}

export class AiUnavailableError extends AiError {
	readonly code = "AI_UNAVAILABLE" as const;
	constructor() {
		super("AI_UNAVAILABLE", 503);
	}
}
export class AiConsentRequiredError extends AiError {
	readonly code = "AI_CONSENT_REQUIRED" as const;
	constructor() {
		super("AI_CONSENT_REQUIRED", 403);
	}
}
export class AiQuotaExceededError extends AiError {
	readonly code = "AI_QUOTA_EXCEEDED" as const;
	constructor() {
		super("AI_QUOTA_EXCEEDED", 429);
	}
}
export class AiInvalidOutputError extends AiError {
	readonly code = "AI_INVALID_OUTPUT" as const;
	constructor() {
		super("AI_INVALID_OUTPUT", 502);
	}
}
