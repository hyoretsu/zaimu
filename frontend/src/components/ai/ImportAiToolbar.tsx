import { LuCheckCheck, LuSparkles } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { useAiEnabled } from "./use-ai-enabled";

/** Review-wide AI actions: query suggestions in batch and accept every one of the items without pendencies. */
export function ImportAiToolbar({
	acceptableCount,
	disabled,
	onAcceptAll,
	onSuggest,
	pending,
	suggestableCount,
}: {
	acceptableCount: number;
	disabled?: boolean;
	onAcceptAll: () => void;
	onSuggest: () => void;
	pending: boolean;
	suggestableCount: number;
}) {
	const enabled = useAiEnabled();
	if (!enabled || (!suggestableCount && !acceptableCount)) return null;
	return (
		<div className="flex flex-wrap items-center gap-2 pb-3">
			<Button
				className="cursor-pointer disabled:cursor-not-allowed"
				disabled={disabled || pending || !suggestableCount}
				onClick={onSuggest}
				size="sm"
				type="button"
				variant="outline"
			>
				<LuSparkles aria-hidden="true" />
				{pending ? "Consultando IA…" : "Sugerir tags com IA"}
			</Button>
			{acceptableCount ? (
				<Button
					className="cursor-pointer disabled:cursor-not-allowed"
					disabled={disabled}
					onClick={onAcceptAll}
					size="sm"
					type="button"
					variant="outline"
				>
					<LuCheckCheck aria-hidden="true" />
					Aceitar todas ({acceptableCount})
				</Button>
			) : null}
			<p className="text-muted-foreground text-xs">
				Itens com duplicata ou outra pendência são aceitos um a um.
			</p>
		</div>
	);
}
