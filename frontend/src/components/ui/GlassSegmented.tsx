import { useId } from "react";
import { cn } from "@/lib/utils";
import { RequiredMark } from "./RequiredMark";

export interface GlassSegmentedOption<T extends string> {
	/** Color of the dot before the label. */
	color?: string;
	label: string;
	value: T;
}

/** Native radio choices keep the segmented control accessible to keyboard and screen-reader users. */
export function GlassSegmented<T extends string>({
	disabled = false,
	label,
	onValueChange,
	options,
	required = false,
	value,
}: {
	disabled?: boolean;
	label: string;
	onValueChange: (value: T) => void;
	options: GlassSegmentedOption<T>[];
	required?: boolean;
	value: T;
}) {
	const name = useId();
	return (
		<fieldset className="grid min-w-0 gap-[7px]" disabled={disabled}>
			<legend className="mb-[7px]" data-slot="field-label">
				{label} {required ? <RequiredMark /> : null}
			</legend>
			<div className="flex min-w-0 gap-0.5 rounded-[13px] border border-white/7 bg-black/20 p-[3px]">
				{options.map(option => (
					<label className="relative min-w-0 flex-1" key={option.value}>
						<input
							checked={option.value === value}
							className="peer sr-only"
							name={name}
							onChange={() => onValueChange(option.value)}
							required={required}
							type="radio"
							value={option.value}
						/>
						<span
							className={cn(
								"flex h-9 min-w-0 cursor-pointer items-center justify-center gap-[7px] rounded-[10px] border px-1.5 text-[13px] font-semibold transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-violet-400 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
								option.value === value
									? "border-white/14 bg-white/10 text-[#f4f4f8]"
									: "border-transparent bg-transparent text-[#a3a3b4] hover:text-[#e4e4ee]",
							)}
						>
							{option.color ? (
								<span
									aria-hidden="true"
									className="size-[7px] shrink-0 rounded-full"
									style={{ background: option.color }}
								/>
							) : null}
							<span className="truncate">{option.label}</span>
						</span>
					</label>
				))}
			</div>
		</fieldset>
	);
}
