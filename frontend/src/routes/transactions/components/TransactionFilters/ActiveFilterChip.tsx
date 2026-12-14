import { LuX } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";

/** Removable chip of an active detail filter. */
export function ActiveFilterChip({
	label,
	onRemove,
	value,
}: {
	label: string;
	onRemove: () => void;
	value: string;
}) {
	return (
		<Chip className="max-w-full pr-1" tone="accent">
			<span className="text-[oklch(0.82_0.12_285)]">{label}</span>
			<span className="min-w-0 truncate">{value}</span>
			<Button
				aria-label={`Remover filtro ${label}`}
				className="size-[18px] rounded-full text-[#a3a3b4]"
				onClick={onRemove}
				size="icon-xs"
				variant="ghost"
			>
				<LuX aria-hidden="true" className="size-3" />
			</Button>
		</Chip>
	);
}
