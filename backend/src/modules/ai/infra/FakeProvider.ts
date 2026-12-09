import type { Static, TSchema } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import type {
	GenerateObjectRequest,
	LlmProvider,
	LlmTier,
	LlmToolTrace,
	LlmUsage,
	RunToolsRequest,
} from "../domain/llm-provider";

export interface FakeProviderOptions {
	/** Overrides the object returned by generateObject (e.g. to simulate invalid output). */
	object?: (req: GenerateObjectRequest) => unknown;
	/** Throws instead of answering. */
	failWith?: Error;
	text?: string;
}

/** Deterministic provider for tests: no network. Records the (already redacted) requests it receives. */
export class FakeProvider implements LlmProvider {
	readonly name = "fake";
	readonly objectRequests: GenerateObjectRequest[] = [];
	readonly toolRequests: RunToolsRequest[] = [];

	constructor(private readonly options: FakeProviderOptions = {}) {}

	modelFor(tier: LlmTier) {
		return `fake-${tier}`;
	}

	private usage(tier: LlmTier): LlmUsage {
		return { inputTokens: 10, model: this.modelFor(tier), outputTokens: 5 };
	}

	async generateObject<S extends TSchema>(req: GenerateObjectRequest<S>) {
		this.objectRequests.push(req);
		if (this.options.failWith) throw this.options.failWith;
		const data = this.options.object ? this.options.object(req) : Value.Create(req.schema);
		return { data: data as Static<S>, usage: this.usage(req.tier) };
	}

	async runTools(req: RunToolsRequest) {
		this.toolRequests.push(req);
		if (this.options.failWith) throw this.options.failWith;
		const toolCalls: LlmToolTrace[] = [];
		const first = req.tools[0];
		if (first && req.maxSteps > 0) {
			const args = Value.Create(first.parameters);
			toolCalls.push({ arguments: args, name: first.name, output: await first.handler(args) });
		}
		return { text: this.options.text ?? "ok", toolCalls, usage: this.usage(req.tier) };
	}
}
