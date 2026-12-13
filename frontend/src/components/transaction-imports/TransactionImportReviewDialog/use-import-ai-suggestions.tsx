import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ImportAiToolbar, ImportItemAiSuggestions, useAiTagSuggestions } from "@/components/ai";
import { addTagText } from "@/components/tags";
import type { TransactionImportItem } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import { useCacheIdentity } from "@/lib/query-cache";
import { applyChangedImportItems } from "@/lib/transaction-import-review-cache";
import { showToast } from "@/stores";

const hasPendency = (item: TransactionImportItem) => Boolean(item.duplicateReason || item.duplicates.length);

/**
 * AI tag and merchant suggestions for an import review. Suggestions are kept apart from the items and
 * only written (`updateItem`) when the user accepts them; accepted items still need normal approval.
 */
export function useImportAiSuggestions({
	importId,
	isItemBusy,
	items,
}: {
	importId: string | null;
	isItemBusy: (item: TransactionImportItem) => boolean;
	items: TransactionImportItem[];
}) {
	const ai = useAiTagSuggestions();
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const [applying, setApplying] = useState(false);

	const apply = async (
		changes: { data: { storeName?: string; tags?: string[] }; itemId: string }[],
		onApplied: (itemId: string) => void,
	) => {
		if (!importId || !changes.length) return;
		setApplying(true);
		let failed = 0;
		for (const { data, itemId } of changes) {
			try {
				const { items } = await dataService.transactionImports.updateItem(importId, itemId, data);
				applyChangedImportItems(queryClient, identity!, importId, items);
				onApplied(itemId);
			} catch {
				failed += 1;
				if (failed === 1) showToast("Não foi possível aplicar a sugestão.", "negative");
			}
		}
		setApplying(false);
		if (!failed)
			showToast(changes.length === 1 ? "Sugestão aplicada." : "Sugestões aplicadas.", "positive");
	};

	const suggestable = items.filter(item => item.description?.trim() || item.storeName?.trim());
	const acceptable = items.filter(item => {
		const suggestion = ai.suggestions[item.id];
		if (!suggestion || hasPendency(item) || isItemBusy(item)) return false;
		const selected = new Set(item.tags.map(tag => tag.toLocaleLowerCase("pt-BR")));
		return suggestion.tags.some(tag => !selected.has(tag.text.toLocaleLowerCase("pt-BR")));
	});

	return {
		renderItem: (item: TransactionImportItem) => (
			<ImportItemAiSuggestions
				currentStoreName={item.storeName}
				currentTags={item.tags}
				disabled={applying || isItemBusy(item)}
				onAcceptMerchant={name =>
					apply([{ data: { storeName: name }, itemId: item.id }], () => ai.dismissMerchant(item.id))
				}
				onAcceptTag={text =>
					apply([{ data: { tags: addTagText(item.tags, text) }, itemId: item.id }], () =>
						ai.dismissTag(item.id, text),
					)
				}
				onRejectMerchant={() => ai.dismissMerchant(item.id)}
				onRejectTag={text => ai.dismissTag(item.id, text)}
				suggestion={ai.suggestions[item.id]}
			/>
		),
		toolbar: (
			<ImportAiToolbar
				acceptableCount={acceptable.length}
				disabled={applying}
				onAcceptAll={() =>
					apply(
						acceptable.map(item => ({
							data: {
								tags: (ai.suggestions[item.id]?.tags ?? []).reduce(
									(tags, tag) => addTagText(tags, tag.text),
									item.tags,
								),
							},
							itemId: item.id,
						})),
						itemId => ai.dismissItem(itemId),
					)
				}
				onSuggest={() =>
					ai.suggest(
						suggestable.map(item => ({
							description: item.description ?? "",
							key: item.id,
							merchant: item.storeName ?? undefined,
						})),
					)
				}
				pending={ai.isPending}
				suggestableCount={suggestable.length}
			/>
		),
	};
}
