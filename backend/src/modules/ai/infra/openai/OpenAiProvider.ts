import type { Static, TSchema } from "@sinclair/typebox";
import type {
	GenerateObjectRequest,
	LlmContentPart,
	LlmMessage,
	LlmProvider,
	LlmTier,
	LlmTool,
	LlmToolTrace,
	LlmUsage,
	RunToolsRequest,
} from "../../domain/llm-provider";
import { fromStrictData, toStrictJsonSchema } from "./strict-schema";

const endpoint = "https://api.openai.com/v1/responses";

interface ResponsesOutputItem {
	arguments?: string;
	call_id?: string;
	content?: { refusal?: string; text?: string; type: string }[];
	name?: string;
	type: string;
}
interface ResponsesBody {
	error?: { message?: string } | null;
	incomplete_details?: { reason?: string } | null;
	output?: ResponsesOutputItem[];
	status?: string;
	usage?: { input_tokens?: number; output_tokens?: number };
}

const toContent = (input: string | LlmContentPart[], role: "assistant" | "user") =>
	typeof input === "string"
		? input
		: input.map(part => {
				if (role === "assistant")
					return { text: part.type === "text" ? part.text : "", type: "output_text" };
				if (part.type === "text") return { text: part.text, type: "input_text" };
				if (part.type === "image")
					return { detail: "auto", image_url: part.dataUrl, type: "input_image" };
				return {
					file_data: `data:application/pdf;base64,${part.dataBase64}`,
					filename: part.filename,
					type: "input_file",
				};
			});

const outputText = (output: ResponsesOutputItem[]) =>
	output
		.filter(item => item.type === "message")
		.flatMap(item => item.content ?? [])
		.map(part => {
			if (part.type === "refusal") throw new Error("openai_refusal");
			return part.type === "output_text" ? (part.text ?? "") : "";
		})
		.join("");

export interface OpenAiProviderConfig {
	apiKey: string;
	fetch?: typeof fetch;
	models: Record<LlmTier, string>;
}

/** Adapter for the OpenAI Responses API (stateless: `store:false`). Never logs prompts or outputs. */
export class OpenAiProvider implements LlmProvider {
	readonly name = "openai";

	constructor(private readonly config: OpenAiProviderConfig) {}

	/** `undefined` (unavailable) without OPENAI_API_KEY, AI_MODEL_FAST or AI_MODEL_SMART. */
	static fromEnv(): OpenAiProvider | undefined {
		const apiKey = process.env.OPENAI_API_KEY?.trim();
		const fast = process.env.AI_MODEL_FAST?.trim();
		const smart = process.env.AI_MODEL_SMART?.trim();
		if (!apiKey || !fast || !smart) return undefined;
		return new OpenAiProvider({ apiKey, models: { fast, smart } });
	}

	modelFor(tier: LlmTier) {
		return this.config.models[tier];
	}

	private async call(body: Record<string, unknown>, signal?: AbortSignal): Promise<ResponsesBody> {
		const response = await (this.config.fetch ?? fetch)(endpoint, {
			body: JSON.stringify({ ...body, store: false }),
			headers: { authorization: `Bearer ${this.config.apiKey}`, "content-type": "application/json" },
			method: "POST",
			signal,
		});
		if (!response.ok) throw new Error(`openai_http_${response.status}`);
		const parsed = (await response.json()) as ResponsesBody;
		if (parsed.error || parsed.status === "failed") throw new Error("openai_failed");
		if (parsed.status === "incomplete") throw new Error("openai_incomplete");
		return parsed;
	}

	private usageOf(model: string, bodies: ResponsesBody[]): LlmUsage {
		return {
			inputTokens: bodies.reduce((sum, body) => sum + (body.usage?.input_tokens ?? 0), 0),
			model,
			outputTokens: bodies.reduce((sum, body) => sum + (body.usage?.output_tokens ?? 0), 0),
		};
	}

	async generateObject<S extends TSchema>(req: GenerateObjectRequest<S>) {
		const model = this.modelFor(req.tier);
		const body = await this.call(
			{
				input: [{ content: toContent(req.input, "user"), role: "user" }],
				instructions: req.system,
				max_output_tokens: req.maxOutputTokens,
				model,
				text: {
					format: {
						name: "result",
						schema: toStrictJsonSchema(req.schema),
						strict: true,
						type: "json_schema",
					},
				},
			},
			req.signal,
		);
		const data = fromStrictData(req.schema, JSON.parse(outputText(body.output ?? [])));
		return { data: data as Static<S>, usage: this.usageOf(model, [body]) };
	}

	async runTools(req: RunToolsRequest) {
		const model = this.modelFor(req.tier);
		const tools = new Map<string, LlmTool>(req.tools.map(tool => [tool.name, tool]));
		const definitions = req.tools.map(tool => ({
			description: tool.description,
			name: tool.name,
			parameters: toStrictJsonSchema(tool.parameters),
			strict: true,
			type: "function",
		}));
		const input: unknown[] = req.messages.map((message: LlmMessage) => ({
			content: toContent(message.content, message.role),
			role: message.role,
		}));
		const bodies: ResponsesBody[] = [];
		const traces: LlmToolTrace[] = [];

		// Up to maxSteps tool rounds, then one final turn with tools disabled so the model must answer.
		for (let step = 0; step <= req.maxSteps; step++) {
			const final = step === req.maxSteps;
			const body = await this.call(
				{
					input,
					instructions: req.system,
					model,
					tool_choice: final ? "none" : "auto",
					tools: definitions,
				},
				req.signal,
			);
			bodies.push(body);
			const output = body.output ?? [];
			const calls = output.filter(item => item.type === "function_call");
			if (calls.length === 0 || final) {
				return { text: outputText(output), toolCalls: traces, usage: this.usageOf(model, bodies) };
			}
			// Stateless (store:false): replay only the function calls, without server-side item ids.
			for (const call of calls)
				input.push({
					arguments: call.arguments,
					call_id: call.call_id,
					name: call.name,
					type: "function_call",
				});
			for (const call of calls) {
				const tool = tools.get(call.name ?? "");
				let result: unknown;
				let parsedArguments: unknown = {};
				if (!tool) {
					result = { error: "unknown_tool" };
				} else {
					try {
						parsedArguments = JSON.parse(call.arguments || "{}");
						result = await tool.handler(parsedArguments);
					} catch {
						result = { error: "tool_failed" };
					}
				}
				traces.push({ arguments: parsedArguments, name: call.name ?? "", output: result });
				input.push({
					call_id: call.call_id,
					output: JSON.stringify(result ?? null),
					type: "function_call_output",
				});
			}
		}
		throw new Error("openai_unreachable");
	}
}
