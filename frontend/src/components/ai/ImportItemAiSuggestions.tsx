import { AiSuggestionBadge } from "@/components/ui/AiSuggestionBadge";
import { AiSuggestedTags } from "./AiSuggestedTags";
import type { AiItemSuggestion } from "./use-ai-tag-suggestions";

/** Per-item AI suggestions in an import review: tag chips plus a normalized merchant name, each accepted one by one. */
export function ImportItemAiSuggestions({
	currentStoreName,
	currentTags,
	disabled,
	onAcceptMerchant,
	onAcceptTag,
	onRejectMerchant,
	onRejectTag,
	suggestion,
}: {
	currentStoreName?: null | string;
	currentTags: string[];
	disabled?: boolean;
	onAcceptMerchant: (name: string) => void;
	onAcceptTag: (text: string) => void;
	onRejectMerchant: () => void;
	onRejectTag: (text: string) => void;
	suggestion: AiItemSuggestion | undefined;
}) {
	if (!suggestion) return null;
	const selected = new Set(currentTags.map(tag => tag.toLocaleLowerCase("pt-BR")));
	const tags = suggestion.tags.filter(tag => !selected.has(tag.text.toLocaleLowerCase("pt-BR")));
	const merchant =
		suggestion.merchantName &&
		suggestion.merchantName.toLocaleLowerCase("pt-BR") !==
			(currentStoreName ?? "").toLocaleLowerCase("pt-BR")
			? suggestion.merchantName
			: undefined;
	if (!tags.length && !merchant) return null;
	return (
		<div className="grid gap-1.5">
			<AiSuggestedTags disabled={disabled} onAccept={onAcceptTag} onReject={onRejectTag} tags={tags} />
			{merchant ? (
				<div className="flex flex-wrap items-center gap-2 text-xs">
					<span className="text-muted-foreground">Estabelecimento:</span>
					<span className="font-medium">{merchant}</span>
					<AiSuggestionBadge
						disabled={disabled}
						label="estabelecimento"
						onAccept={() => onAcceptMerchant(merchant)}
						onReject={onRejectMerchant}
					/>
				</div>
			) : null}
		</div>
	);
}
