import type { Static, TSchema } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import { operation } from "@zaimu/observability";
import {
	AiConsentRequiredError,
	AiInvalidOutputError,
	AiQuotaExceededError,
	AiUnavailableError,
	type GenerateObjectRequest,
	type LlmContentPart,
	type LlmMessage,
	type LlmProvider,
	type LlmToolTrace,
	type LlmUsage,
	type RunToolsRequest,
} from "../domain/llm-provider";
import { redact } from "../domain/redact";
import { getAiProvider } from "../infra/provider-registry";
import { isAiEnabled } from "./ai-settings";
import {
	type AiUsageStatus,
	type AiUsageStore,
	dailyRequestLimit,
	requestTimeoutMs,
	sqlAiUsageStore,
} from "./ai-usage";

export interface AiGatewayDeps {
	dailyLimit: () => number;
	isEnabled: (userId: string) => Promise<boolean>;
	provider: () => LlmProvider | undefined;
	timeoutMs: () => number;
	usage: AiUsageStore;
}

const defaultDeps: AiGatewayDeps = {
	dailyLimit: dailyRequestLimit,
	isEnabled: isAiEnabled,
	provider: getAiProvider,
	timeoutMs: requestTimeoutMs,
	usage: sqlAiUsageStore,
};

const redactParts = (input: string | LlmContentPart[]) =>
	typeof input === "string"
		? redact(input)
		: input.map(part => (part.type === "text" ? { ...part, text: redact(part.text) } : part));

const redactMessages = (messages: LlmMessage[]): LlmMessage[] =>
	messages.map(message => ({ ...message, content: redactParts(message.content) }));

const isTimeout = (error: unknown) => error instanceof DOMException && error.name === "TimeoutError";

/**
 * The only code allowed to call an LLM provider. Order: consent -> availability -> daily quota -> redact ->
 * provider (timeout + abort) -> schema revalidation -> usage metadata (never content) -> OTel span.
 */
export const createAiGateway = (overrides: Partial<AiGatewayDeps> = {}) => {
	const deps = { ...defaultDeps, ...overrides };

	const execute = async <T extends { usage: LlmUsage }>(
		userId: string,
		task: GenerateObjectRequest["task"],
		tier: GenerateObjectRequest["tier"],
		signal: AbortSignal | undefined,
		call: (provider: LlmProvider, signal: AbortSignal) => Promise<T>,
		validate: (result: T) => boolean,
	): Promise<T> => {
		if (!(await deps.isEnabled(userId))) throw new AiConsentRequiredError();
		const provider = deps.provider();
		if (!provider) throw new AiUnavailableError();
		if ((await deps.usage.countToday(userId, task)) >= deps.dailyLimit())
			throw new AiQuotaExceededError();

		const started = performance.now();
		const timeout = AbortSignal.timeout(deps.timeoutMs());
		const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
		let status: AiUsageStatus = "OK";
		let usage: LlmUsage = { inputTokens: 0, model: provider.modelFor(tier), outputTokens: 0 };
		try {
			const result = await operation("ai.gateway", () => call(provider, combined), {
				"ai.provider": provider.name,
				"ai.task": task,
				"ai.tier": tier,
			});
			usage = result.usage;
			if (!validate(result)) {
				status = "INVALID_OUTPUT";
				throw new AiInvalidOutputError();
			}
			return result;
		} catch (error) {
			if (error instanceof AiInvalidOutputError) throw error;
			if (isTimeout(error) || timeout.aborted) {
				status = "TIMEOUT";
				throw new AiUnavailableError();
			}
			status = "ERROR";
			if (error instanceof AiUnavailableError) throw error;
			// Provider failures (network, HTTP, malformed payload) never leak provider details or content.
			throw new AiUnavailableError();
		} finally {
			await deps.usage
				.record({
					inputTokens: usage.inputTokens,
					latencyMs: Math.round(performance.now() - started),
					model: usage.model,
					outputTokens: usage.outputTokens,
					provider: provider.name,
					status,
					task,
					userId,
				})
				.catch(() => undefined);
		}
	};

	return {
		async generateObject<S extends TSchema>(
			userId: string,
			req: GenerateObjectRequest<S>,
		): Promise<{ data: Static<S>; usage: LlmUsage }> {
			const result = await execute(
				userId,
				req.task,
				req.tier,
				req.signal,
				(provider, signal) =>
					provider.generateObject({ ...req, input: redactParts(req.input), signal }),
				candidate => Value.Check(req.schema, candidate.data),
			);
			return result;
		},
		async runTools(
			userId: string,
			req: RunToolsRequest,
		): Promise<{ text: string; toolCalls: LlmToolTrace[]; usage: LlmUsage }> {
			return execute(
				userId,
				req.task,
				req.tier,
				req.signal,
				(provider, signal) =>
					provider.runTools({ ...req, messages: redactMessages(req.messages), signal }),
				() => true,
			);
		},
	};
};

export type AiGateway = ReturnType<typeof createAiGateway>;
export const aiGateway = createAiGateway();
