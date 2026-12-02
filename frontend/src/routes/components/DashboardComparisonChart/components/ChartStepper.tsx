interface ChartStepperProps {
	label: string;
	max: number;
	min: number;
	onChange: (value: number) => void;
	value: number;
}

const stepButton =
	"flex size-[30px] cursor-pointer items-center justify-center rounded-[9px] border-0 bg-transparent p-0 text-[#f4f4f8] hover:bg-white/[.08]";

export function ChartStepper({ label, max, min, onChange, value }: ChartStepperProps) {
	return (
		<div
			style={{
				alignItems: "center",
				background: "rgba(255,255,255,.04)",
				border: "1px solid rgba(255,255,255,.1)",
				borderRadius: 12,
				display: "flex",
				gap: 2,
				height: 40,
				padding: "0 4px 0 14px",
			}}
		>
			<span style={{ color: "#a3a3b4", fontSize: 13, marginRight: 8 }}>{label}</span>
			<button
				aria-label="Diminuir"
				className={stepButton}
				onClick={() => onChange(Math.max(min, value - 1))}
				type="button"
			>
				<svg
					fill="none"
					height="14"
					stroke="currentColor"
					strokeLinecap="round"
					strokeWidth="2.4"
					viewBox="0 0 24 24"
					width="14"
				>
					<path d="M5 12h14" />
				</svg>
			</button>
			<span
				style={{
					color: "#f4f4f8",
					fontSize: 14,
					fontVariantNumeric: "tabular-nums",
					fontWeight: 700,
					minWidth: 22,
					textAlign: "center",
				}}
			>
				{value}
			</span>
			<button
				aria-label="Aumentar"
				className={stepButton}
				onClick={() => onChange(Math.min(max, value + 1))}
				type="button"
			>
				<svg
					fill="none"
					height="14"
					stroke="currentColor"
					strokeLinecap="round"
					strokeWidth="2.4"
					viewBox="0 0 24 24"
					width="14"
				>
					<path d="M5 12h14" />
					<path d="M12 5v14" />
				</svg>
			</button>
		</div>
	);
}
