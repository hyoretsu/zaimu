import { useState } from "react";
import { usePostAiSuggestTags } from "@/lib/api";
import { showToast } from "@/stores";
import { aiErrorMessage } from "./ai-errors";

export const maxAiSuggestionBatch = 100;

export interface AiSuggestionInput {
	currency?: string;
	description: string;
	key: string;
	merchant?: string;
}

export interface AiItemSuggestion {
	merchantName?: string;
	tags: { isNew: boolean; text: string }[];
}

/** Holds AI tag/merchant suggestions per key. Nothing is applied here: callers apply on explicit accept. */
export function useAiTagSuggestions() {
	const mutation = usePostAiSuggestTags();
	const [suggestions, setSuggestions] = useState<Record<string, AiItemSuggestion>>({});

	const suggest = async (inputs: AiSuggestionInput[]) => {
		const items = inputs
			.map(item => ({
				...item,
				description: item.description.trim(),
				merchant: item.merchant?.trim() || undefined,
			}))
			.filter(item => item.description || item.merchant)
			.map(item => ({ ...item, description: item.description || item.merchant! }));
		try {
			const received: Record<string, AiItemSuggestion> = {};
			for (let start = 0; start < items.length; start += maxAiSuggestionBatch) {
				const result = await mutation.mutateAsync({
					body: { items: items.slice(start, start + maxAiSuggestionBatch) },
				});
				for (const { key, merchantName, tags } of result.suggestions)
					if (tags.length || merchantName) received[key] = { merchantName, tags };
			}
			setSuggestions(current => ({ ...current, ...received }));
			if (!Object.keys(received).length) showToast("A IA não encontrou sugestões.", "info");
			return received;
		} catch (error) {
			showToast(aiErrorMessage(error), "negative");
			return {};
		}
	};

	const update = (key: string, change: (current: AiItemSuggestion) => AiItemSuggestion) =>
		setSuggestions(current => {
			const existing = current[key];
			if (!existing) return current;
			const next = change(existing);
			const { [key]: _removed, ...rest } = current;
			return next.tags.length || next.merchantName ? { ...rest, [key]: next } : rest;
		});

	return {
		dismissItem: (key: string) =>
			setSuggestions(current => {
				const { [key]: _removed, ...rest } = current;
				return rest;
			}),
		dismissMerchant: (key: string) => update(key, current => ({ ...current, merchantName: undefined })),
		dismissTag: (key: string, text: string) =>
			update(key, current => ({ ...current, tags: current.tags.filter(tag => tag.text !== text) })),
		isPending: mutation.isPending,
		suggest,
		suggestions,
	};
}
