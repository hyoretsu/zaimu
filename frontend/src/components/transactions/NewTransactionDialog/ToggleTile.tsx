import type { IconType } from "react-icons";
import { ACCENT } from "./transaction-kinds";

/** Switch row of the extras step (charges, fees, debt), with a colored icon and a summary line. */
export function ToggleTile({
	checked,
	color,
	description,
	disabled = false,
	icon: Icon,
	label,
	onCheckedChange,
}: {
	checked: boolean;
	color: string;
	description: string;
	disabled?: boolean;
	icon: IconType;
	label: string;
	onCheckedChange: (checked: boolean) => void;
}) {
	return (
		<button
			aria-checked={checked}
			className="flex w-full cursor-pointer items-center gap-3 rounded-2xl p-3 text-left disabled:cursor-not-allowed"
			disabled={disabled}
			onClick={() => onCheckedChange(!checked)}
			role="switch"
			style={{
				background: checked ? "oklch(0.55 0.21 285 / .1)" : "rgba(255,255,255,.03)",
				border: `1px solid ${checked ? "oklch(0.7 0.18 285 / .45)" : "rgba(255,255,255,.07)"}`,
				opacity: disabled ? 0.45 : 1,
				transition: "background .25s, border-color .25s, opacity .25s",
			}}
			type="button"
		>
			<span
				className="flex size-[38px] shrink-0 items-center justify-center rounded-xl"
				style={{ background: `${color}24`, color }}
			>
				<Icon aria-hidden="true" className="size-[18px]" />
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="text-sm font-bold text-[#f4f4f8]">{label}</span>
				<span className="text-xs text-[#8b8b9e]">{description}</span>
			</span>
			<SwitchTrack checked={checked} />
		</button>
	);
}

export function SwitchTrack({ checked }: { checked: boolean }) {
	return (
		<span
			aria-hidden="true"
			className="relative h-6 w-[42px] shrink-0 rounded-xl"
			style={{ background: checked ? ACCENT : "rgba(255,255,255,.12)", transition: "background .25s" }}
		>
			<span
				className="absolute top-[3px] left-[3px] size-[18px] rounded-full bg-white"
				style={{
					boxShadow: "0 2px 6px rgba(0,0,0,.4)",
					transform: checked ? "translateX(18px)" : "none",
					transition: "transform .32s cubic-bezier(.34,1.56,.64,1)",
				}}
			/>
		</span>
	);
}
