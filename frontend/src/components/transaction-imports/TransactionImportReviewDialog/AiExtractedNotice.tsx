import { cn } from "@/lib/utils";
import { reviewChip } from "./review-styles";

/** Marks a batch read by AI: every item must be checked and approved one by one. */
export function AiExtractedNotice() {
	return (
		<div className="flex flex-wrap items-center gap-2 rounded-[14px] border border-white/8 bg-white/[.035] px-3 py-2.5 text-[13px]">
			<span className={cn(reviewChip, "border-white/15 text-[#f4f4f8]")}>Lido por IA, conferir</span>
			<span className="text-[#a3a3b4]">
				Estas transações foram lidas por IA e podem conter erros. A aprovação em lote não está
				disponível: confira e aprove item a item.
			</span>
		</div>
	);
}
