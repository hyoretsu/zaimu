import { type ReactNode, useId } from "react";
import type { IconType } from "react-icons";
import { cn } from "@/lib/utils";
import { RequiredMark } from "./RequiredMark";

export interface ChoiceGroupOption<T extends string> {
	disabled?: boolean;
	icon?: IconType;
	label: string;
	value: T;
}

/**
 * Glass choice control backed by native radios. `segmented` joins the options in one scrollable track; `chips`
 * wraps them as separate pills (weekdays, tags).
 */
export function ChoiceGroup<T extends string>({
	before,
	className,
	disabled = false,
	label,
	layout = "segmented",
	onValueChange,
	options,
	required = false,
	value,
}: {
	/** Content between the label and the options (e.g. a search field). */
	before?: ReactNode;
	/** Extra classes for the options track (e.g. a grid on phones). */
	className?: string;
	disabled?: boolean;
	label: string;
	layout?: "chips" | "segmented";
	onValueChange: (value: T) => void;
	options: ChoiceGroupOption<T>[];
	required?: boolean;
	value: T;
}) {
	const name = useId();
	const chips = layout === "chips";
	return (
		<fieldset className="grid min-w-0 gap-[7px]" disabled={disabled}>
			<legend className="mb-[7px]" data-slot="field-label">
				{label} {required ? <RequiredMark /> : null}
			</legend>
			{before}
			<div
				className={cn(
					"flex min-w-0",
					chips
						? "flex-wrap gap-1.5"
						: "[scrollbar-width:none] gap-0.5 overflow-x-auto rounded-[13px] border border-white/7 bg-black/22 p-[3px]",
					className,
				)}
			>
				{options.map(option => {
					const checked = option.value === value;
					return (
						<label
							className={cn("relative min-w-0", chips ? "" : "flex-[1_0_auto]")}
							key={option.value}
						>
							<input
								checked={checked}
								className="peer sr-only"
								disabled={option.disabled}
								name={name}
								onChange={() => onValueChange(option.value)}
								required={required}
								type="radio"
								value={option.value}
							/>
							<span
								className={cn(
									"flex h-9 cursor-pointer items-center justify-center gap-1.5 border text-[13px] font-semibold whitespace-nowrap transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-violet-400 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0",
									chips ? "rounded-[11px] px-3" : "rounded-[10px] px-[11px]",
									checked
										? chips
											? "border-[oklch(0.7_0.18_285/.55)] bg-[oklch(0.55_0.2_285/.22)] text-white"
											: "border-white/16 bg-[oklch(0.55_0.21_285)] text-white"
										: chips
											? "border-white/10 bg-white/3 text-[#c4c4d2] hover:text-[#e4e4ee]"
											: "border-transparent bg-transparent text-[#a3a3b4] hover:text-[#e4e4ee]",
								)}
							>
								{option.icon ? <option.icon aria-hidden="true" /> : null}
								{option.label}
							</span>
						</label>
					);
				})}
			</div>
		</fieldset>
	);
}
