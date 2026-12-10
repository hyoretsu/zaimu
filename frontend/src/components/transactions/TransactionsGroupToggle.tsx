import { LuCalendarClock, LuChevronDown, LuChevronUp, LuEyeOff } from "react-icons/lu";

/** Collapsed hidden or future rows of a statement day, as a bar inside the day card. */
export function TransactionsGroupToggle({
	expanded,
	kind,
	onClick,
	entryCount,
}: {
	expanded: boolean;
	kind: "future" | "hidden";
	onClick: () => void;
	entryCount: number;
}) {
	const singularDescription = kind === "future" ? "movimentação futura" : "movimentação oculta";
	const pluralDescription = kind === "future" ? "movimentações futuras" : "movimentações ocultas";
	const countLabel = `${entryCount} ${entryCount === 1 ? singularDescription : pluralDescription}`;
	const actionLabel = `${expanded ? "Minimizar" : "Expandir"} ${pluralDescription}`;
	const Icon = kind === "future" ? LuCalendarClock : LuEyeOff;
	const Chevron = expanded ? LuChevronUp : LuChevronDown;

	return (
		<button
			aria-expanded={expanded}
			aria-label={actionLabel}
			className="flex h-[46px] w-full cursor-pointer items-center justify-between gap-3 border-0 bg-white/[.015] px-3.5 text-[13px] font-semibold text-[#a3a3b4] transition-colors hover:bg-white/4 hover:text-[#f4f4f8] sm:h-11 sm:px-5"
			onClick={onClick}
			type="button"
		>
			<span className="flex min-w-0 items-center gap-2.5">
				<span className="flex size-[26px] shrink-0 items-center justify-center rounded-lg border border-dashed border-white/18">
					<Icon aria-hidden="true" className="size-3.5" />
				</span>
				<span className="truncate">{countLabel}</span>
			</span>
			<span className="flex shrink-0 items-center gap-1.5 text-xs text-[#8b8b9e]">
				<span className="max-sm:hidden">{expanded ? "Minimizar" : "Expandir"}</span>
				<Chevron aria-hidden="true" className="size-4 sm:size-[15px]" />
			</span>
		</button>
	);
}
