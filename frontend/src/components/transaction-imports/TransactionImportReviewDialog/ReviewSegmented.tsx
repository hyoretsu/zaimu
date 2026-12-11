import { cn } from "@/lib/utils";
import { reviewCaption } from "./review-styles";

/** Captioned segmented control of the review filters; scrolls sideways when its options overflow. */
export function ReviewSegmented<Value extends string>({
	label,
	onChange,
	options,
	value,
}: {
	label: string;
	onChange: (value: Value) => void;
	options: { label: string; value: Value }[];
	value: Value;
}) {
	return (
		<div className="grid min-w-0 gap-[7px]">
			<p className={reviewCaption}>{label}</p>
			<fieldset
				aria-label={label}
				className="m-0 flex min-w-0 [scrollbar-width:none] gap-0.5 overflow-x-auto rounded-[13px] border border-white/7 bg-black/20 p-[3px]"
			>
				{options.map(option => {
					const on = option.value === value;
					return (
						<button
							aria-pressed={on}
							className={cn(
								"flex h-[34px] flex-[1_0_auto] cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-semibold whitespace-nowrap transition-colors",
								on
									? "border-white/14 bg-white/10 text-[#f4f4f8]"
									: "border-transparent bg-transparent text-[#a3a3b4] hover:text-[#f4f4f8]",
							)}
							key={option.value}
							onClick={() => onChange(option.value)}
							type="button"
						>
							{option.label}
						</button>
					);
				})}
			</fieldset>
		</div>
	);
}
