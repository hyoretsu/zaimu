import type { ReactNode } from "react";

export function TransactionDateHeader({
	dateLabel,
	endingBalance,
	relativeLabel,
}: {
	dateLabel: string;
	endingBalance?: ReactNode;
	relativeLabel?: string;
}) {
	const separatorIndex = dateLabel.indexOf(",");
	const weekdayLabel = separatorIndex === -1 ? dateLabel : dateLabel.slice(0, separatorIndex);
	const remainingDateLabel = separatorIndex === -1 ? "" : dateLabel.slice(separatorIndex);

	return (
		<header className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1">
			<div className="flex min-w-0 items-center gap-2">
				<h2 className="m-0 text-sm font-medium text-[#a3a3b4]">
					<strong className="font-bold text-[#f4f4f8]">{weekdayLabel}</strong>
					{remainingDateLabel}
				</h2>
				{relativeLabel ? (
					<span className="rounded-full border border-[oklch(0.7_0.18_285/.35)] bg-[oklch(0.55_0.2_285/.16)] px-2 py-0.5 text-[11px] font-bold text-[oklch(0.82_0.12_285)]">
						{relativeLabel}
					</span>
				) : null}
			</div>
			{endingBalance ? (
				<p className="m-0 text-[13px] whitespace-nowrap text-[#8b8b9e]">
					Saldo final{" "}
					<strong className="font-semibold text-[#e4e4ee] tabular-nums">{endingBalance}</strong>
				</p>
			) : null}
		</header>
	);
}
