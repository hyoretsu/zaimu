import {
	flowOption,
	flowOptionSelectedStyle,
} from "@/components/transactions/NewTransactionDialog/flow-styles";
import { Checkbox } from "@/components/ui/Checkbox";
import { cn } from "@/lib/utils";

/** Checkable tag row of the flow appearance of the tag picker. */
export function FlowTagRow({
	checked,
	onToggle,
	tag,
}: {
	checked: boolean;
	onToggle: () => void;
	tag: string;
}) {
	const id = `flow-tag-${tag}`;
	return (
		<label
			className={cn(flowOption, "has-focus-visible:bg-white/6")}
			htmlFor={id}
			style={checked ? flowOptionSelectedStyle : undefined}
		>
			<Checkbox
				checked={checked}
				className="size-[18px] rounded-md border-white/20 data-checked:border-[oklch(0.7_0.18_285/.6)] data-checked:bg-[oklch(0.55_0.21_285)] data-checked:text-white dark:data-checked:bg-[oklch(0.55_0.21_285)]"
				id={id}
				onCheckedChange={onToggle}
			/>
			<span className="min-w-0 flex-1 truncate">{tag}</span>
		</label>
	);
}
