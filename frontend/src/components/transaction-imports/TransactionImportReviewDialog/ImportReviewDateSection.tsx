import type { ReactNode } from "react";
import { LuCheckCheck, LuChevronDown, LuChevronUp } from "react-icons/lu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { reviewIconButton, reviewOutlineButton } from "./review-styles";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** One day of the review: a sticky header with the date tile, Aprovar todas and the collapse toggle, then its items. */
export function ImportReviewDateSection({
	approveAllDisabled,
	approveAllPending,
	children,
	collapsed,
	date,
	dateLabel,
	itemCount,
	onApproveAll,
	onCollapsedChange,
}: {
	approveAllDisabled: boolean;
	approveAllPending: boolean;
	children: ReactNode;
	collapsed: boolean;
	/** `YYYY-MM-DD`. */
	date: string;
	dateLabel: string;
	itemCount: number;
	onApproveAll: () => void;
	onCollapsedChange: (collapsed: boolean) => void;
}) {
	const actionLabel = collapsed
		? `Expandir transações de ${dateLabel}`
		: `Minimizar transações de ${dateLabel}`;
	const countLabel = `${itemCount} ${itemCount === 1 ? "transação" : "transações"}`;
	const Chevron = collapsed ? LuChevronDown : LuChevronUp;

	return (
		<section className="flex flex-col gap-2">
			<div className="sticky top-0 z-[3] flex items-center justify-between gap-2.5 bg-[linear-gradient(180deg,rgba(20,20,26,1)_70%,rgba(20,20,26,0))] pt-2.5 pb-1.5">
				<div className="flex min-w-0 items-center gap-2.5">
					<div
						aria-hidden="true"
						className="flex size-[38px] shrink-0 flex-col items-center justify-center rounded-[11px] border border-white/8 bg-white/4"
					>
						<span className="text-[15px] leading-none font-bold text-[#f4f4f8]">
							{date.slice(8, 10)}
						</span>
						<span className="text-[9px] leading-[1.2] font-bold tracking-[.06em] text-[#8b8b9e] uppercase">
							{MONTHS[Number(date.slice(5, 7)) - 1]}
						</span>
					</div>
					<div className="min-w-0">
						<h3 className="m-0 text-sm font-bold text-[#f4f4f8] tabular-nums">{dateLabel}</h3>
						<p className="mt-px mb-0 text-xs text-[#8b8b9e]">{countLabel}</p>
					</div>
				</div>
				<div className="flex shrink-0 items-center gap-1.5">
					<button
						className={reviewOutlineButton}
						disabled={approveAllDisabled}
						onClick={onApproveAll}
						type="button"
					>
						<LuCheckCheck aria-hidden="true" className="size-[15px]" />
						{approveAllPending ? "Aprovando…" : "Aprovar todas"}
					</button>
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								aria-expanded={!collapsed}
								aria-label={actionLabel}
								className={reviewIconButton}
								onClick={() => onCollapsedChange(!collapsed)}
								type="button"
							>
								<Chevron aria-hidden="true" className="size-[15px]" />
							</button>
						</TooltipTrigger>
						<TooltipContent>{actionLabel}</TooltipContent>
					</Tooltip>
				</div>
			</div>
			{collapsed ? null : (
				<div className="overflow-hidden rounded-[20px] border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.018))] shadow-[inset_0_1px_0_rgba(255,255,255,.06)] [contain-intrinsic-size:auto_480px] [content-visibility:auto] [&>*+*]:border-t [&>*+*]:border-white/6">
					{children}
				</div>
			)}
		</section>
	);
}
