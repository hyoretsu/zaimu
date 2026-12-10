import { LuLoaderCircle, LuSparkles } from "react-icons/lu";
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
	appearance = "default",
	context,
	disabled,
	onValueChange,
	value,
}: {
	/** `flow` matches the dark step dialogs (new purchase and new transaction). */
	appearance?: "default" | "flow";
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
	const suggest = () =>
		ai.suggest([
			{
				currency: context.currency,
				description,
				key: formKey,
				merchant: merchant || undefined,
			},
		]);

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
			{appearance === "flow" ? (
				<button
					className="flex h-9 cursor-pointer items-center gap-2 justify-self-start rounded-full border border-[oklch(0.7_0.18_285/.3)] bg-[oklch(0.55_0.21_285/.12)] px-3.5 text-[13px] font-semibold text-[#e4e4ee] transition-colors hover:bg-[oklch(0.55_0.21_285/.2)] disabled:cursor-not-allowed disabled:opacity-60"
					disabled={disabled || ai.isPending}
					onClick={suggest}
					type="button"
				>
					{ai.isPending ? (
						<LuLoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
					) : (
						<LuSparkles aria-hidden="true" className="size-3.5 text-[oklch(0.76_0.17_285)]" />
					)}
					{ai.isPending ? "Consultando IA…" : "Sugerir tags com IA"}
				</button>
			) : (
				<Button
					className="cursor-pointer justify-self-start disabled:cursor-not-allowed"
					disabled={disabled || ai.isPending}
					onClick={suggest}
					size="sm"
					type="button"
					variant="outline"
				>
					<LuSparkles />
					{ai.isPending ? "Consultando IA…" : "Sugerir tags com IA"}
				</Button>
			)}
		</div>
	);
}
