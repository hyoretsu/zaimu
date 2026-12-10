import { LuX } from "react-icons/lu";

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
		<span className="inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-[oklch(0.7_0.18_285/.35)] bg-[oklch(0.55_0.2_285/.14)] pr-1 pl-2.5 text-xs font-semibold whitespace-nowrap text-[#e4e4ee] sm:h-[26px]">
			<span className="text-[oklch(0.82_0.12_285)]">{label}</span>
			<span className="min-w-0 truncate">{value}</span>
			<button
				aria-label={`Remover filtro ${label}`}
				className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#a3a3b4] transition-colors hover:bg-white/10 hover:text-[#f4f4f8] sm:size-[18px]"
				onClick={onRemove}
				type="button"
			>
				<LuX aria-hidden="true" className="size-3" />
			</button>
		</span>
	);
}
