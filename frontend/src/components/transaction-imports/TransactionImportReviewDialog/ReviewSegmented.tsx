import { Button } from "@/components/ui/Button";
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
						<Button
							aria-pressed={on}
							className={cn(
								"flex-[1_0_auto] rounded-[10px]",
								on
									? "border-white/14 bg-white/10 text-[#f4f4f8] hover:bg-white/10"
									: "text-[#a3a3b4] hover:bg-transparent hover:text-[#f4f4f8]",
							)}
							key={option.value}
							onClick={() => onChange(option.value)}
							size="md"
							type="button"
							variant="ghost"
						>
							{option.label}
						</Button>
					);
				})}
			</fieldset>
		</div>
	);
}
