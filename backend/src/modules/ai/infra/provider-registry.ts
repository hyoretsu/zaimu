import type { LlmProvider } from "../domain/llm-provider";
import { FakeProvider } from "./FakeProvider";
import { OpenAiProvider } from "./openai/OpenAiProvider";

let override: LlmProvider | undefined | null = null;

/** Test hook: `undefined` forces "unavailable", `null` restores environment resolution. */
export const setAiProviderForTests = (provider: LlmProvider | undefined | null) => {
	override = provider;
};

/** Resolves the adapter named by AI_PROVIDER (default openai); `undefined` when it is not configured. */
export const getAiProvider = (): LlmProvider | undefined => {
	if (override !== null) return override;
	const name = (process.env.AI_PROVIDER || "openai").toLowerCase();
	if (name === "openai") return OpenAiProvider.fromEnv();
	if (name === "fake" && process.env.NODE_ENV === "test") return new FakeProvider();
	return undefined;
};
