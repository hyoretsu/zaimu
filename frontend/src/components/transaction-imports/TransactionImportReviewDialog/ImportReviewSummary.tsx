import { LuArrowLeftRight, LuCircleAlert, LuListChecks } from "react-icons/lu";
import { cn } from "@/lib/utils";
import { reviewChip, reviewChipTone } from "./review-styles";

const plural = (count: number, one: string, other: string) => `${count} ${count === 1 ? one : other}`;

/** Counters above the review: items left, suggested transfers and items with pendencies (shows them). */
export function ImportReviewSummary({
	onShowPending,
	pendingCount,
	remainingLabel,
	suggestionCount,
}: {
	onShowPending: () => void;
	pendingCount: number;
	remainingLabel: string;
	suggestionCount: number;
}) {
	return (
		<div className="flex flex-wrap gap-1.5">
			<span className={cn(reviewChip, reviewChipTone.neutral)}>
				<LuListChecks aria-hidden="true" className="size-3" />
				{remainingLabel}
			</span>
			{suggestionCount > 0 ? (
				<span className={cn(reviewChip, reviewChipTone.accent)}>
					<LuArrowLeftRight aria-hidden="true" className="size-3" />
					{plural(suggestionCount, "transferência sugerida", "transferências sugeridas")}
				</span>
			) : null}
			{pendingCount > 0 ? (
				<button
					className={cn(
						reviewChip,
						"cursor-pointer border-[rgba(251,191,36,.35)] bg-[rgba(251,191,36,.1)] text-[#fcd34d] transition-colors hover:bg-[rgba(251,191,36,.16)]",
					)}
					onClick={onShowPending}
					type="button"
				>
					<LuCircleAlert aria-hidden="true" className="size-3" />
					{plural(pendingCount, "com pendência", "com pendências")}
				</button>
			) : null}
		</div>
	);
}
