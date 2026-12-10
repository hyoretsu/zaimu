import type { ReactNode } from "react";
import { formatLocalDate } from "@/lib/date";

/** Head of a statement day card: date tile, weekday with its relative pill and the day's ending balance. */
export function TransactionDateHeader({
	date,
	endingBalance,
	relativeLabel,
}: {
	/** Day in yyyy-mm-dd. */
	date: string;
	endingBalance?: ReactNode;
	relativeLabel?: string;
}) {
	const weekday = formatLocalDate(date, { weekday: "long" }).replace(/^./, character =>
		character.toUpperCase(),
	);
	const month = formatLocalDate(date, { month: "short" }).replace(".", "");

	return (
		<header className="flex items-center justify-between gap-2.5 border-b border-white/6 bg-white/2 px-3.5 py-2.5 sm:gap-4 sm:px-5 sm:py-3">
			<div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
				<div className="flex size-[38px] shrink-0 flex-col items-center justify-center rounded-[11px] border border-white/8 bg-white/4 sm:size-[42px] sm:rounded-xl">
					<span className="text-[15px] leading-none font-bold text-[#f4f4f8] tabular-nums sm:text-[17px]">
						{date.slice(8, 10)}
					</span>
					<span className="text-[9px] leading-[1.2] font-bold tracking-[.06em] text-[#8b8b9e] uppercase sm:text-[10px]">
						{month}
					</span>
				</div>
				<div className="flex min-w-0 flex-col gap-0.5 sm:gap-[3px]">
					<div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
						<h2 className="m-0 truncate text-sm font-bold text-[#f4f4f8] sm:text-[15px]">
							{weekday}
						</h2>
						{relativeLabel ? (
							<span className="shrink-0 rounded-full border border-[oklch(0.7_0.18_285/.35)] bg-[oklch(0.55_0.2_285/.16)] px-[7px] text-[10.5px] font-bold text-[oklch(0.82_0.12_285)] sm:px-2 sm:py-px sm:text-[11px]">
								{relativeLabel}
							</span>
						) : null}
					</div>
					<span className="text-xs text-[#8b8b9e] tabular-nums sm:text-[12.5px]">
						{formatLocalDate(date)}
					</span>
				</div>
			</div>
			{endingBalance ? (
				<div className="flex shrink-0 flex-col items-end gap-px sm:gap-0.5">
					<span className="text-[10px] font-bold tracking-[.08em] text-[#8b8b9e] uppercase sm:text-[11px]">
						Saldo final
					</span>
					<strong className="text-sm font-bold text-[#f4f4f8] tabular-nums sm:text-[15px]">
						{endingBalance}
					</strong>
				</div>
			) : null}
		</header>
	);
}
