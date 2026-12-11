import { LuArrowUpDown, LuCalendarDays, LuEye } from "react-icons/lu";
import type { Transaction } from "@/lib/api";
import { formatLocalDate, formatLocalTime } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { TimeGapBadge } from "./TimeGapBadge";
import { timeGap } from "./transfer-suggestion-display";
import type { TransferSuggestionPair } from "./types";

function TimelineEntry({ transaction }: { transaction: Transaction }) {
	return (
		<div className="relative grid grid-cols-[44px_minmax(0,1fr)] items-center gap-2.5">
			<span className="justify-self-center bg-[#18181e] py-0.5 text-xs font-semibold text-[#c4c4d2] tabular-nums">
				{formatLocalTime(transaction.time) ?? "—"}
			</span>
			<p className="m-0 text-sm leading-[1.35] font-semibold text-pretty [overflow-wrap:anywhere] text-[#f4f4f8]">
				{transaction.description || (transaction.type === "INCOME" ? "Entrada" : "Saída")}
			</p>
		</div>
	);
}

/** One suggested pair: day, time gap, amount and both descriptions joined by a timeline. */
export function SuggestionPairCard({
	index,
	onView,
	pair,
}: {
	index: number;
	onView: () => void;
	pair: TransferSuggestionPair;
}) {
	const { counterpart, transaction } = pair;
	const gap = timeGap(transaction.time, counterpart.time);
	return (
		<article
			className="flex flex-col gap-3 rounded-[18px] border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.02))] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,.06)]"
			style={{
				animation: `zgRise .4s ${(0.06 + index * 0.04).toFixed(2)}s cubic-bezier(.22,.8,.3,1) both`,
			}}
		>
			<div className="flex flex-wrap items-center justify-between gap-2.5">
				<div className="flex flex-wrap items-center gap-1.5">
					<span className="inline-flex h-6 items-center gap-[5px] rounded-[8px] border border-white/8 bg-white/4 px-[9px] text-xs font-semibold text-[#e4e4ee] tabular-nums">
						<LuCalendarDays aria-hidden="true" className="size-3" />
						{formatLocalDate(transaction.date)}
					</span>
					<TimeGapBadge {...gap} />
				</div>
				<strong className="text-[17px] font-extrabold tracking-[-0.01em] text-[#f4f4f8] tabular-nums">
					{createCurrencyFormatter(transaction.bookingCurrency ?? "BRL", undefined, {
						exact: true,
					}).format(Number(transaction.amount))}
				</strong>
			</div>
			<div className="relative flex flex-col gap-2">
				<span
					aria-hidden="true"
					className="absolute top-[22px] bottom-[22px] left-[21px] w-px bg-[linear-gradient(180deg,rgba(255,255,255,.2),oklch(0.7_0.18_285/.6),rgba(255,255,255,.2))]"
				/>
				<TimelineEntry transaction={transaction} />
				<div className="relative grid grid-cols-[44px_minmax(0,1fr)] items-center gap-2.5">
					<span className="flex size-[22px] items-center justify-center justify-self-center rounded-full border border-[oklch(0.7_0.18_285/.5)] bg-[#1d1b2b] text-[#f4f4f8]">
						<LuArrowUpDown aria-hidden="true" className="size-3" />
					</span>
					<span className="text-[11px] font-bold tracking-[.08em] text-[#8b8b9e] uppercase">
						Par sugerido
					</span>
				</div>
				<TimelineEntry transaction={counterpart} />
			</div>
			<button
				className="inline-flex h-[38px] cursor-pointer items-center gap-[7px] self-end rounded-[12px] border border-white/12 bg-white/6 px-3.5 text-[13px] font-semibold text-[#f4f4f8] transition-colors hover:border-white/20 hover:bg-white/12"
				onClick={onView}
				type="button"
			>
				<LuEye aria-hidden="true" className="size-[15px]" />
				Ver 2 transações
			</button>
		</article>
	);
}
