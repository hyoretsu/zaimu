import { calendarShimmer } from "./calendar-skeleton";
import { type CalendarRange, summarizeRange } from "./range-calendar";

interface RangeFooterProps {
	loading: boolean;
	mobile: boolean;
	onApply: () => void;
	onCancel: () => void;
	onClear?: () => void;
	range: CalendarRange;
}

export function RangeFooter({ loading, mobile, onApply, onCancel, onClear, range }: RangeFooterProps) {
	const summary = summarizeRange(range);
	const canApply = summary.complete && !loading;
	return (
		<div
			style={{
				alignItems: "center",
				background: "rgba(255,255,255,.02)",
				borderTop: "1px solid rgba(255,255,255,.07)",
				display: "flex",
				flexWrap: "wrap",
				gap: 12,
				padding: mobile ? "12px 16px 16px" : "14px 20px",
			}}
		>
			{loading ? (
				<span
					style={{ ...calendarShimmer, borderRadius: 6, display: "block", height: 16, width: 160 }}
				/>
			) : (
				<div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
					<span
						key={summary.label}
						style={{
							animation: "zcFade .3s ease",
							color: summary.complete ? "#f4f4f8" : "#8b8b9e",
							fontSize: 14,
							fontWeight: 700,
							whiteSpace: "nowrap",
						}}
					>
						{summary.label}
					</span>
					<span style={{ color: "#8b8b9e", fontSize: 12 }}>{summary.hint}</span>
				</div>
			)}
			<div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
				{onClear && (
					<button className="zc-footer-btn" onClick={onClear} style={ghostButton} type="button">
						Limpar
					</button>
				)}
				<button className="zc-footer-btn" onClick={onCancel} style={ghostButton} type="button">
					Cancelar
				</button>
				<button
					className="zc-footer-btn"
					disabled={!canApply}
					onClick={onApply}
					style={{
						background: canApply ? "oklch(0.55 0.21 285)" : "rgba(255,255,255,.06)",
						border: "1px solid rgba(255,255,255,.22)",
						borderRadius: 12,
						boxShadow: canApply ? "inset 0 1px 0 rgba(255,255,255,.25)" : "none",
						color: canApply ? "#fff" : "#75758a",
						cursor: canApply ? "pointer" : "not-allowed",
						font: "inherit",
						fontSize: 13,
						fontWeight: 700,
						height: 40,
						padding: "0 18px",
						transition: "background .25s, color .25s, transform .15s",
					}}
					type="button"
				>
					Aplicar
				</button>
			</div>
		</div>
	);
}

const ghostButton = {
	background: "transparent",
	border: "1px solid rgba(255,255,255,.1)",
	borderRadius: 12,
	color: "#c4c4d2",
	cursor: "pointer",
	font: "inherit",
	fontSize: 13,
	fontWeight: 600,
	height: 40,
	padding: "0 16px",
	transition: "background .2s, transform .15s",
} as const;
