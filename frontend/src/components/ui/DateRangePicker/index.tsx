import { format, parseISO } from "date-fns";
import { useState } from "react";
import { LuCalendarDays, LuChevronDown, LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { calendarShimmer } from "./calendar-skeleton";
import { formatDateRange } from "./date-range-label";
import { type CalendarRange, dayKey, makeDate, MONTHS, pickDate } from "./range-calendar";
import { RangeFooter } from "./RangeFooter";
import { RangeMonthGrid } from "./RangeMonthGrid";
import { RangePresets } from "./RangePresets";
import type { DateRangeValue } from "./types";

interface DateRangePickerProps {
	className?: string;
	/** Renders the calendar placeholders (presets, month and footer) instead of its content. */
	loading?: boolean;
	onChange: (value: DateRangeValue) => void;
	triggerLabel?: string;
	value: DateRangeValue;
}

const toRange = ({ endDate, startDate }: DateRangeValue): CalendarRange => ({
	end: endDate ? parseISO(endDate) : null,
	start: startDate ? parseISO(startDate) : null,
});
const toIso = (date: Date) => format(date, "yyyy-MM-dd");

const navButtonStyle = {
	alignItems: "center",
	background: "rgba(255,255,255,.03)",
	border: "1px solid rgba(255,255,255,.08)",
	borderRadius: 11,
	color: "#c4c4d2",
	cursor: "pointer",
	display: "flex",
	height: 36,
	justifyContent: "center",
	padding: 0,
	transition: "background .2s, color .2s, transform .15s",
	width: 36,
} as const;

export function DateRangePicker({
	className,
	loading = false,
	onChange,
	triggerLabel,
	value,
}: DateRangePickerProps) {
	const mobile = useMediaQuery("(max-width: 640px)");
	const [open, setOpen] = useState(false);
	const [range, setRange] = useState<CalendarRange>(() => toRange(value));
	const [hover, setHover] = useState<Date | null>(null);
	const [view, setView] = useState(() => {
		const base = toRange(value).start ?? new Date();
		return { month: base.getMonth(), year: base.getFullYear() };
	});
	const [slide, setSlide] = useState({ count: 0, direction: "Next" as "Next" | "Prev" });
	const [pop, setPop] = useState<{ count: number; key: number | null }>({ count: 0, key: null });
	const today = (() => {
		const now = new Date();
		return makeDate(now.getFullYear(), now.getMonth(), now.getDate());
	})();

	const handleOpenChange = (next: boolean) => {
		if (next) {
			const draft = toRange(value);
			const base = draft.start ?? new Date();
			setRange(draft);
			setView({ month: base.getMonth(), year: base.getFullYear() });
			setSlide({ count: 0, direction: "Next" });
			setPop({ count: 0, key: null });
		}
		setHover(null);
		setOpen(next);
	};
	const go = (delta: number) => {
		setView(current => {
			const next = makeDate(current.year, current.month + delta, 1);
			return { month: next.getMonth(), year: next.getFullYear() };
		});
		setSlide(current => ({ count: current.count + 1, direction: delta > 0 ? "Next" : "Prev" }));
	};
	const jumpTo = (date: Date) => {
		const forward = date.getFullYear() * 12 + date.getMonth() >= view.year * 12 + view.month;
		const same = date.getFullYear() === view.year && date.getMonth() === view.month;
		setView({ month: date.getMonth(), year: date.getFullYear() });
		setSlide(current => ({
			count: same ? current.count : current.count + 1,
			direction: forward ? "Next" : "Prev",
		}));
	};
	const handlePick = (date: Date) => {
		setRange(current => pickDate(current, date));
		setHover(null);
		setPop(current => ({ count: current.count + 1, key: dayKey(date) }));
	};
	const handlePreset = (preset: { end: Date; start: Date }) => {
		setRange({ end: preset.end, start: preset.start });
		setPop(current => ({ count: current.count + 1, key: dayKey(preset.end) }));
		jumpTo(preset.end);
	};
	const handleApply = () => {
		if (!range.start || !range.end) return;
		onChange({ endDate: toIso(range.end), startDate: toIso(range.start) });
		setOpen(false);
	};
	const hasValue = !!(value.startDate || value.endDate);
	const slideAnimation = slide.count
		? `zc${slide.direction}${slide.count % 2 ? "A" : "B"} .32s cubic-bezier(.22,.8,.3,1)`
		: undefined;

	return (
		<Popover onOpenChange={handleOpenChange} open={open}>
			<PopoverTrigger asChild>
				<button
					className={cn(
						"zc-trigger flex h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-[14px] border px-3.5 text-sm font-semibold text-[#f4f4f8] transition-[border-color,background] duration-250",
						open
							? "border-[oklch(0.7_0.18_285/.5)] bg-[oklch(0.6_0.2_285/.12)]"
							: "border-white/10 bg-white/4 hover:border-white/24",
						className,
					)}
					type="button"
				>
					<LuCalendarDays className="size-4 shrink-0" />
					<span className="min-w-0 truncate">{triggerLabel ?? formatDateRange(value)}</span>
					<LuChevronDown
						className="size-3.5 shrink-0 text-[#8b8b9e]"
						style={{
							transform: open ? "rotate(180deg)" : "none",
							transition: "transform .35s cubic-bezier(.34,1.56,.64,1)",
						}}
					/>
				</button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				aria-label="Selecionar período"
				className="zc-panel w-auto gap-0 rounded-3xl border border-white/10 p-0 ring-0"
				onOpenAutoFocus={event => event.preventDefault()}
				sideOffset={10}
				style={{
					background: "rgba(16,16,22,.86)",
					boxShadow: "inset 0 1px 0 rgba(255,255,255,.08), 0 30px 60px -20px rgba(0,0,0,.85)",
					fontFamily: '"Figtree",ui-sans-serif,system-ui,sans-serif',
					width: mobile ? "calc(100vw - 2rem)" : undefined,
				}}
			>
				<div
					style={{
						display: "flex",
						flexDirection: mobile ? "column" : "row",
						gap: mobile ? 14 : 18,
						padding: mobile ? 16 : 20,
					}}
				>
					<RangePresets
						loading={loading}
						mobile={mobile}
						onSelect={handlePreset}
						range={range}
						today={today}
					/>
					<div
						style={{
							alignSelf: "stretch",
							background: "rgba(255,255,255,.07)",
							display: mobile ? "none" : "block",
							width: 1,
						}}
					/>
					<div style={{ display: "flex", flex: 1, flexDirection: "column", gap: 12, minWidth: 0 }}>
						<div
							style={{
								alignItems: "center",
								display: "flex",
								gap: 8,
								justifyContent: "space-between",
							}}
						>
							<button
								aria-label="Mês anterior"
								className="zc-nav"
								onClick={() => go(-1)}
								style={navButtonStyle}
								type="button"
							>
								<LuChevronLeft className="size-4" strokeWidth={2.2} />
							</button>
							{loading ? (
								<span
									style={{
										...calendarShimmer,
										borderRadius: 6,
										display: "block",
										height: 16,
										width: 120,
									}}
								/>
							) : (
								<p
									key={`${view.year}-${view.month}`}
									style={{
										animation: slideAnimation,
										color: "#f4f4f8",
										fontSize: 15,
										fontWeight: 700,
										letterSpacing: "-0.01em",
										margin: 0,
									}}
								>
									{MONTHS[view.month]} {view.year}
								</p>
							)}
							<button
								aria-label="Próximo mês"
								className="zc-nav"
								onClick={() => go(1)}
								style={navButtonStyle}
								type="button"
							>
								<LuChevronRight className="size-4" strokeWidth={2.2} />
							</button>
						</div>
						<RangeMonthGrid
							animation={slideAnimation}
							hover={hover}
							loading={loading}
							mobile={mobile}
							month={view.month}
							onHover={setHover}
							onPick={handlePick}
							pop={pop.key}
							popCount={pop.count}
							range={range}
							today={today}
							year={view.year}
						/>
					</div>
				</div>
				<RangeFooter
					loading={loading}
					mobile={mobile}
					onApply={handleApply}
					onCancel={() => setOpen(false)}
					onClear={
						hasValue
							? () => {
									onChange({});
									setOpen(false);
								}
							: undefined
					}
					range={range}
				/>
			</PopoverContent>
		</Popover>
	);
}
