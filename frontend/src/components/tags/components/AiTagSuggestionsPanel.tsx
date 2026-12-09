import { LuSparkles } from "react-icons/lu";
import { AiSuggestedTags, useAiEnabled, useAiTagSuggestions } from "@/components/ai";
import { Button } from "@/components/ui/Button";
import { addTagText } from "../tag-text";

export interface TagAiContext {
	currency?: string;
	description?: string;
	merchant?: string;
}

const formKey = "form";

/** Opt-in AI tag suggestions for a single record; tags are only added when the user accepts a chip. */
export function AiTagSuggestionsPanel({
	context,
	disabled,
	onValueChange,
	value,
}: {
	context: TagAiContext;
	disabled?: boolean;
	onValueChange: (tags: string[]) => void;
	value: string[];
}) {
	const enabled = useAiEnabled();
	const ai = useAiTagSuggestions();
	const description = context.description?.trim() ?? "";
	const merchant = context.merchant?.trim() ?? "";
	if (!enabled || (!description && !merchant)) return null;
	const selected = new Set(value.map(tag => tag.toLocaleLowerCase("pt-BR")));
	const tags = (ai.suggestions[formKey]?.tags ?? []).filter(
		tag => !selected.has(tag.text.toLocaleLowerCase("pt-BR")),
	);

	return (
		<div className="grid gap-2">
			<AiSuggestedTags
				disabled={disabled}
				onAccept={text => {
					onValueChange(addTagText(value, text));
					ai.dismissTag(formKey, text);
				}}
				onReject={text => ai.dismissTag(formKey, text)}
				tags={tags}
			/>
			<Button
				className="cursor-pointer justify-self-start disabled:cursor-not-allowed"
				disabled={disabled || ai.isPending}
				onClick={() =>
					ai.suggest([
						{
							currency: context.currency,
							description,
							key: formKey,
							merchant: merchant || undefined,
						},
					])
				}
				size="sm"
				type="button"
				variant="outline"
			>
				<LuSparkles />
				{ai.isPending ? "Consultando IA…" : "Sugerir tags com IA"}
			</Button>
		</div>
	);
}
