import type { IconType } from "react-icons";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { accountsTileAurora } from "@/routes/accounts/components/accounts-styles";
import { formatRecurrenceCount } from "./HiddenRecurrencesToggle";

/** Aurora tile with a direction total for the forecast period and how many recurrences make it up. */
export function RecurrenceSummaryCard({
	count,
	currencyCode,
	amount,
	flip = false,
	values,
	label,
	period,
	icon: Icon,
}: {
	/** Recurrences with an occurrence in the period. */
	count?: number;
	currencyCode: string;
	amount: number;
	/** Swaps the aurora colors, setting expenses apart from incomes. */
	flip?: boolean;
	values?: Array<{ amount: number; currency: string }>;
	label: string;
	period?: string;
	icon: IconType;
}) {
	return (
		<div className="relative isolate flex min-w-0 items-center gap-3.5 overflow-hidden rounded-[22px] border border-white/12 bg-[rgba(18,18,24,.9)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.12)] sm:p-[18px]">
			<span
				aria-hidden="true"
				className="pointer-events-none absolute -inset-[35%] -z-10 blur-[28px]"
				style={{ background: flip ? accountsTileAurora.count : accountsTileAurora.total }}
			/>
			<span
				aria-hidden="true"
				className="flex size-[42px] shrink-0 items-center justify-center rounded-[13px] border border-white/16 bg-black/25 text-[#f4f4f8] shadow-[inset_0_1px_0_rgba(255,255,255,.08)]"
			>
				<Icon className="size-[18px]" />
			</span>
			<div className="flex min-w-0 flex-col gap-[3px]">
				<p className="m-0 text-[12.5px] font-semibold text-white/82">
					{label}
					{period ? ` - ${period}` : ""}
				</p>
				<p className="m-0 truncate text-[21px] leading-7 font-extrabold tracking-[-0.02em] whitespace-nowrap text-white tabular-nums sm:text-[23px]">
					<PreferredMoneyAmount values={values ?? [{ amount, currency: currencyCode }]} />
				</p>
				{count === undefined ? null : (
					<p className="m-0 text-xs text-white/70">{formatRecurrenceCount(count)}</p>
				)}
			</div>
		</div>
	);
}
