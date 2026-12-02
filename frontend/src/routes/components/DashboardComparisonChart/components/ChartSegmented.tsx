import type { CSSProperties } from "react";

interface ChartSegmentedProps<T extends string> {
	className?: string;
	items: Array<{ id: T; label: string }>;
	onChange: (id: T) => void;
	style?: CSSProperties;
	value: T;
}

/** Two-option segmented control with the design's sliding indicator. */
export function ChartSegmented<T extends string>({ items, onChange, style, value }: ChartSegmentedProps<T>) {
	const index = Math.max(
		0,
		items.findIndex(item => item.id === value),
	);
	return (
		<div
			role="tablist"
			style={{
				background: "rgba(255,255,255,.05)",
				border: "1px solid rgba(255,255,255,.08)",
				borderRadius: 14,
				display: "grid",
				gap: 0,
				gridTemplateColumns: "1fr 1fr",
				padding: 4,
				position: "relative",
				...style,
			}}
		>
			<span
				aria-hidden="true"
				style={{
					background: "rgba(255,255,255,.1)",
					borderRadius: 10,
					boxShadow: "inset 0 1px 0 rgba(255,255,255,.12)",
					height: 34,
					left: `calc(4px + ${index} * (100% - 8px) / ${items.length})`,
					pointerEvents: "none",
					position: "absolute",
					top: 4,
					transition: "left .5s cubic-bezier(.22,1,.36,1)",
					width: `calc((100% - 8px) / ${items.length})`,
				}}
			/>
			{items.map(item => {
				const active = item.id === value;
				return (
					<button
						aria-selected={active}
						key={item.id}
						onClick={() => onChange(item.id)}
						role="tab"
						style={{
							background: "transparent",
							border: 0,
							borderRadius: 10,
							color: active ? "#fff" : "#a3a3b4",
							cursor: "pointer",
							font: "inherit",
							fontSize: 13,
							fontWeight: 600,
							height: 34,
							padding: "0 14px",
							position: "relative",
							transition: "all .25s",
							zIndex: 1,
						}}
						type="button"
					>
						{item.label}
					</button>
				);
			})}
		</div>
	);
}
