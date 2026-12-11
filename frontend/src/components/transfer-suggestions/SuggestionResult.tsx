import { LuArrowLeftRight, LuCheck, LuX } from "react-icons/lu";
import { GlassResult, glassResultRise } from "@/components/ui/GlassResult";
import { suggestionSideTitle } from "./SuggestionSideCard";
import type { TransferSuggestionOutcome, TransferSuggestionPair } from "./types";

const results = {
	accepted: {
		description: "As duas transações agora formam uma única transferência.",
		icon: LuCheck,
		title: "Transferência combinada",
		tone: "positive",
	},
	rejected: {
		description: "Este par não será sugerido novamente.",
		icon: LuX,
		title: "Sugestão recusada",
		tone: "negative",
	},
} as const;

/** Animated confirmation shown after a pair is combined or refused, with a bar draining until it closes. */
export function SuggestionResult({
	outcome,
	pair,
}: {
	outcome: TransferSuggestionOutcome;
	pair: TransferSuggestionPair;
}) {
	return (
		<GlassResult {...results[outcome]} barRise>
			<div
				className="flex max-w-full items-center gap-2 rounded-[12px] border border-white/8 bg-white/[.035] px-3 py-2 text-[12.5px] text-[#c4c4d2]"
				style={{ animation: glassResultRise(0.3) }}
			>
				<span className="min-w-0 truncate">{suggestionSideTitle(pair.transaction)}</span>
				<LuArrowLeftRight aria-hidden="true" className="size-[13px] shrink-0 text-[#f4f4f8]" />
				<span className="min-w-0 truncate">{suggestionSideTitle(pair.counterpart)}</span>
			</div>
		</GlassResult>
	);
}
