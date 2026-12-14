import { LuArrowLeftRight, LuCircleAlert, LuListChecks } from "react-icons/lu";
import { Chip } from "@/components/ui/Chip";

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
			<Chip tone="neutral">
				<LuListChecks aria-hidden="true" className="size-3" />
				{remainingLabel}
			</Chip>
			{suggestionCount > 0 ? (
				<Chip tone="accent">
					<LuArrowLeftRight aria-hidden="true" className="size-3" />
					{plural(suggestionCount, "transferência sugerida", "transferências sugeridas")}
				</Chip>
			) : null}
			{pendingCount > 0 ? (
				<Chip asChild tone="warning">
					<button
						className="cursor-pointer transition-colors hover:bg-[rgba(251,191,36,.16)]"
						onClick={onShowPending}
						type="button"
					>
						<LuCircleAlert aria-hidden="true" className="size-3" />
						{plural(pendingCount, "com pendência", "com pendências")}
					</button>
				</Chip>
			) : null}
		</div>
	);
}
