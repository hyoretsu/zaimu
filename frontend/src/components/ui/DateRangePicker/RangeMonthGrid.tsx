import { calendarShimmer } from "./calendar-skeleton";
import { type CalendarRange, dayKey, makeDate, MONTHS, WEEKDAYS } from "./range-calendar";

const ACCENT = "linear-gradient(160deg,#b197fc,#7c3aed)";

interface RangeMonthGridProps {
	animation?: string;
	hover: Date | null;
	loading: boolean;
	mobile: boolean;
	month: number;
	onHover: (date: Date | null) => void;
	onPick: (date: Date) => void;
	pop: number | null;
	popCount: number;
	range: CalendarRange;
	today: Date;
	year: number;
}

export function RangeMonthGrid({
	animation,
	hover,
	loading,
	mobile,
	month,
	onHover,
	onPick,
	pop,
	popCount,
	range,
	today,
	year,
}: RangeMonthGridProps) {
	const dot = mobile ? 36 : 38;
	const columns = "repeat(7,minmax(0,1fr))";
	const weekdays = (
		<div style={{ display: "grid", gridTemplateColumns: columns }}>
			{WEEKDAYS.map((weekday, index) => (
				<span
					// biome-ignore lint/suspicious/noArrayIndexKey: weekday initials repeat
					key={index}
					style={{
						color: "#75758a",
						fontSize: 11,
						fontWeight: 700,
						letterSpacing: ".06em",
						padding: "4px 0",
						textAlign: "center",
					}}
				>
					{weekday}
				</span>
			))}
		</div>
	);
	if (loading)
		return (
			<>
				{weekdays}
				<div style={{ overflow: "hidden" }}>
					<div style={{ display: "grid", gridTemplateColumns: columns, rowGap: 4 }}>
						{Array.from({ length: 42 }, (_, index) => (
							<span
								// biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholder grid
								key={index}
								style={{ display: "flex", justifyContent: "center", padding: "2px 0" }}
							>
								<span
									style={{
										...calendarShimmer,
										animationDelay: `${((index % 7) + Math.floor(index / 7)) * 0.04}s`,
										borderRadius: 12,
										display: "block",
										height: dot,
										opacity: index < 2 || index > 36 ? 0.35 : 1,
										width: dot,
									}}
								/>
							</span>
						))}
					</div>
				</div>
			</>
		);
	const offset = makeDate(year, month, 1).getDay();
	const lastDay = makeDate(year, month + 1, 0).getDate();
	const upper = range.end ?? (range.start && hover ? hover : null);
	let a = range.start;
	let b = upper;
	if (a && b && dayKey(b) < dayKey(a)) [a, b] = [b, a];
	const keyA = a ? dayKey(a) : null;
	const keyB = b ? dayKey(b) : null;
	const preview = !range.end && !!range.start;
	const popAnimation = popCount % 2 ? "zcPopA" : "zcPopB";
	return (
		<>
			{weekdays}
			<div style={{ overflow: "hidden" }}>
				<div
					onMouseLeave={() => onHover(null)}
					style={{
						animation,
						display: "grid",
						gridTemplateColumns: columns,
						rowGap: 4,
						width: mobile ? "100%" : 7 * 44,
					}}
				>
					{Array.from({ length: 42 }, (_, index) => {
						const date = makeDate(year, month, index - offset + 1);
						const key = dayKey(date);
						const inMonth = date.getMonth() === month;
						const column = index % 7;
						const isA = key === keyA;
						const isB = key === keyB;
						const ends = isA || isB;
						const single = keyA === keyB;
						const mid = !!keyA && !!keyB && key > keyA && key < keyB;
						const isToday = key === dayKey(today);
						const bandOn = inMonth && !!keyA && !!keyB && !single && (mid || ends);
						const leftEdge = isA || column === 0 || date.getDate() === 1;
						const rightEdge = isB || column === 6 || date.getDate() === lastDay;
						return (
							<button
								aria-label={`${date.getDate()} de ${MONTHS[date.getMonth()]}`}
								aria-pressed={ends && inMonth}
								disabled={!inMonth}
								// biome-ignore lint/suspicious/noArrayIndexKey: fixed 6x7 grid
								key={index}
								onClick={() => onPick(date)}
								onMouseEnter={() => {
									if (range.start && !range.end) onHover(date);
								}}
								style={{
									alignItems: "center",
									background: "transparent",
									border: 0,
									cursor: inMonth ? "pointer" : "default",
									display: "flex",
									font: "inherit",
									height: dot + 4,
									justifyContent: "center",
									padding: 0,
									position: "relative",
									visibility: inMonth ? "visible" : "hidden",
								}}
								type="button"
							>
								<span
									style={{
										background: bandOn
											? preview
												? "oklch(0.6 0.2 285 / .1)"
												: "oklch(0.6 0.2 285 / .18)"
											: "transparent",
										borderBottomLeftRadius: leftEdge && !isA ? 12 : 0,
										borderBottomRightRadius: rightEdge && !isB ? 12 : 0,
										borderTopLeftRadius: leftEdge && !isA ? 12 : 0,
										borderTopRightRadius: rightEdge && !isB ? 12 : 0,
										bottom: 2,
										left: isA ? "50%" : 0,
										position: "absolute",
										right: isB ? "50%" : 0,
										top: 2,
										transition: "background .25s ease",
									}}
								/>
								<span
									style={{
										alignItems: "center",
										animation:
											ends && pop === key
												? `${popAnimation} .45s cubic-bezier(.34,1.56,.64,1)`
												: "none",
										background: ends ? ACCENT : "transparent",
										border: `1px solid ${ends ? "rgba(255,255,255,.25)" : isToday ? "oklch(0.7 0.18 285 / .55)" : "transparent"}`,
										borderRadius: 12,
										boxShadow: ends
											? "inset 0 1px 0 rgba(255,255,255,.3), 0 6px 18px -6px rgba(124,58,237,.7)"
											: "none",
										color: ends ? "#fff" : mid ? "#e9e4ff" : "#d4d4de",
										display: "flex",
										fontSize: 14,
										fontVariantNumeric: "tabular-nums",
										fontWeight: ends ? 800 : 600,
										height: dot,
										justifyContent: "center",
										position: "relative",
										transition: "background .2s, color .2s, border-color .2s",
										width: dot,
										zIndex: 1,
									}}
								>
									{date.getDate()}
									<span
										style={{
											background: ends ? "#fff" : "#a78bfa",
											borderRadius: 2,
											bottom: 5,
											display: isToday ? "block" : "none",
											height: 4,
											left: "50%",
											marginLeft: -2,
											position: "absolute",
											width: 4,
										}}
									/>
								</span>
							</button>
						);
					})}
				</div>
			</div>
		</>
	);
}
