import type { CSSProperties } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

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
					borderRadius: 12,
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
					<Button
						aria-selected={active}
						className={cn(
							"relative z-[1] h-[34px] rounded-xl px-3.5 text-[13px] hover:bg-transparent",
							active ? "text-white hover:text-white" : "text-[#a3a3b4]",
						)}
						key={item.id}
						onClick={() => onChange(item.id)}
						role="tab"
						variant="ghost"
					>
						{item.label}
					</Button>
				);
			})}
		</div>
	);
}
