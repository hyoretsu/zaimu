import { addMonths, endOfMonth, format, startOfMonth } from "date-fns";
import { useRef } from "react";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import type { DateRangeValue } from "@/components/ui/DateRangePicker/types";
import { dashboardColors } from "./dashboard-motion";

type Period = "custom" | "last" | "month" | "today";

const order: Period[] = ["today", "month", "last", "custom"];
const labels = {
	desktop: { custom: "Personalizado", last: "Mês anterior", month: "Mês atual", today: "Hoje" },
	mobile: { custom: "Outro", last: "Anterior", month: "Este mês", today: "Hoje" },
} as const;

interface DashboardDateFilterProps {
	mobile?: boolean;
	onChange: (value: DateRangeValue) => void;
	value: DateRangeValue;
}

const iso = (date: Date) => format(date, "yyyy-MM-dd");

function rangeOf(period: Exclude<Period, "custom">): DateRangeValue {
	const now = new Date();
	if (period === "today") return { endDate: iso(now), startDate: iso(now) };
	const base = period === "month" ? now : addMonths(now, -1);
	return { endDate: iso(endOfMonth(base)), startDate: iso(startOfMonth(base)) };
}

function periodOf(value: DateRangeValue): Period {
	for (const period of ["today", "month", "last"] as const) {
		const range = rangeOf(period);
		if (value.startDate === range.startDate && value.endDate === range.endDate) return period;
	}
	return "custom";
}

/** Period tabs with a sliding indicator; "Personalizado" opens the range picker. */
export function DashboardDateFilter({ mobile = false, onChange, value }: DashboardDateFilterProps) {
	const pickerRef = useRef<HTMLSpanElement>(null);
	const active = periodOf(value);
	const index = order.indexOf(active);
	const text = labels[mobile ? "mobile" : "desktop"];
	return (
		<div
			aria-label="Período"
			className="relative grid max-w-full [scrollbar-width:none] grid-cols-4 gap-0 overflow-x-auto rounded-2xl border border-white/8 bg-white/4 p-1 leading-[normal] backdrop-blur-lg"
			role="tablist"
			style={{ boxSizing: "border-box", width: mobile ? "100%" : 460 }}
		>
			<span
				aria-hidden="true"
				className="pointer-events-none absolute rounded-[10px] bg-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,.12)]"
				style={{
					height: 36,
					left: `calc(4px + ${index} * (100% - 8px) / 4)`,
					top: 4,
					transition: "left .5s cubic-bezier(.22,1,.36,1)",
					width: "calc((100% - 8px) / 4)",
				}}
			/>
			{order.map(period => (
				<button
					aria-selected={active === period}
					className="relative z-[1] h-9 min-w-0 cursor-pointer overflow-hidden rounded-[10px] border-0 bg-transparent font-semibold text-ellipsis whitespace-nowrap transition-all duration-250"
					key={period}
					onClick={() => {
						if (period === "custom") {
							pickerRef.current?.querySelector("button")?.click();
							return;
						}
						onChange(rangeOf(period));
					}}
					role="tab"
					style={{
						color: active === period ? "#fff" : dashboardColors.muted,
						fontSize: mobile ? 12 : 13,
						padding: mobile ? "0 4px" : "0 14px",
					}}
					type="button"
				>
					{text[period]}
				</button>
			))}
			<span
				className="pointer-events-none absolute top-0 right-0 bottom-0 w-1/4 opacity-0"
				ref={pickerRef}
			>
				<DateRangePicker
					className="h-full w-full"
					onChange={nextValue =>
						onChange(nextValue.startDate || nextValue.endDate ? nextValue : rangeOf("today"))
					}
					value={value}
				/>
			</span>
		</div>
	);
}
