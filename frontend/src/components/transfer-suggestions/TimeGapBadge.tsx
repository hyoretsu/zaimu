import { LuClock3 } from "react-icons/lu";
import { cn } from "@/lib/utils";
import type { TimeGapTone } from "./transfer-suggestion-display";

const tones: Record<TimeGapTone, string> = {
	apart: "border-[rgba(251,191,36,.3)] bg-[rgba(251,191,36,.1)] text-[#fcd34d]",
	same: "border-[rgba(52,211,153,.3)] bg-[rgba(52,211,153,.1)] text-[#6ee7b7]",
	unknown: "border-white/8 bg-white/4 text-[#c4c4d2]",
};

export function TimeGapBadge({ label, tone }: { label: string; tone: TimeGapTone }) {
	return (
		<span
			className={cn(
				"inline-flex h-6 shrink-0 items-center gap-[5px] rounded-[8px] border px-[9px] text-xs font-semibold whitespace-nowrap",
				tones[tone],
			)}
		>
			<LuClock3 aria-hidden="true" className="size-3" />
			{label}
		</span>
	);
}
