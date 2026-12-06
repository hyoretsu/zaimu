import type { CSSProperties } from "react";
import { calendarShimmer } from "./calendar-skeleton";
import { type CalendarRange, dayKey, presetRanges } from "./range-calendar";

const skeletonWidths = [70, 110, 120, 86, 104, 80];

interface RangePresetsProps {
	loading: boolean;
	mobile: boolean;
	onSelect: (range: { end: Date; start: Date }) => void;
	range: CalendarRange;
	today: Date;
}

export function RangePresets({ loading, mobile, onSelect, range, today }: RangePresetsProps) {
	const wrap: CSSProperties = mobile
		? {
				display: "flex",
				gap: 6,
				margin: "0 -16px",
				overflowX: "auto",
				padding: "0 16px",
				scrollbarWidth: "none",
			}
		: { display: "flex", flexDirection: "column", gap: 4, width: 150 };
	if (loading)
		return (
			<div style={wrap}>
				{skeletonWidths.map((width, index) => (
					<span
						key={width}
						style={{
							...calendarShimmer,
							animationDelay: `${index * 0.06}s`,
							borderRadius: mobile ? 11 : 6,
							display: "block",
							flexShrink: 0,
							height: mobile ? 36 : 16,
							margin: mobile ? 0 : "10px 12px",
							width: mobile ? 92 : width,
						}}
					/>
				))}
			</div>
		);
	return (
		<div style={wrap}>
			{presetRanges(today).map(preset => {
				const on =
					!!range.start &&
					!!range.end &&
					dayKey(range.start) === dayKey(preset.start) &&
					dayKey(range.end) === dayKey(preset.end);
				return (
					<button
						className="zc-preset"
						data-on={on || undefined}
						key={preset.label}
						onClick={() => onSelect(preset)}
						style={{
							background: on ? "oklch(0.6 0.2 285 / .18)" : "transparent",
							border: `1px solid ${on ? "oklch(0.7 0.18 285 / .45)" : mobile ? "rgba(255,255,255,.08)" : "transparent"}`,
							borderRadius: 11,
							color: on ? "#fff" : "#a3a3b4",
							cursor: "pointer",
							flexShrink: 0,
							font: "inherit",
							fontSize: 13,
							fontWeight: on ? 700 : 500,
							height: 36,
							padding: "0 12px",
							textAlign: "left",
							transition: "background .2s, color .2s, border-color .2s",
							whiteSpace: "nowrap",
						}}
						type="button"
					>
						{preset.label}
					</button>
				);
			})}
		</div>
	);
}
