import type { ReactNode } from "react";
import { LuChevronDown, LuChevronUp, LuEyeOff } from "react-icons/lu";
import { AuroraTile } from "@/components/ui/GlassDialog";
import { recurringListCard } from "./recurring-styles";

export function formatRecurrenceCount(count: number) {
	return `${count} ${count === 1 ? "recorrência" : "recorrências"}`;
}

/** Collapsible glass card holding the paused and ended recurrences. */
export function HiddenRecurrencesToggle({
	children,
	description = "pausadas ou encerradas",
	expanded,
	hiddenCount,
	label,
	onClick,
}: {
	/** Rows shown while expanded. */
	children?: ReactNode;
	description?: string;
	expanded: boolean;
	hiddenCount: number;
	label: string;
	onClick: () => void;
}) {
	const actionLabel = expanded
		? `Minimizar recorrências ${label.toLowerCase()}`
		: `Expandir recorrências ${label.toLowerCase()}`;
	const Chevron = expanded ? LuChevronUp : LuChevronDown;

	return (
		<section className={recurringListCard}>
			<button
				aria-expanded={expanded}
				aria-label={actionLabel}
				className="flex w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-[18px] py-4 text-left text-[#f4f4f8] transition-colors hover:bg-white/2"
				onClick={onClick}
				type="button"
			>
				<AuroraTile size={36}>
					<LuEyeOff className="size-4" />
				</AuroraTile>
				<span className="min-w-0 flex-1">
					<span className="block text-[15px] font-bold">{label}</span>
					<span className="block text-[12.5px] text-[#8b8b9e]">
						{formatRecurrenceCount(hiddenCount)} · {description}
					</span>
				</span>
				<Chevron aria-hidden="true" className="size-[17px] text-[#a3a3b4]" />
			</button>
			{expanded && children ? (
				<div className="[animation:zgRise_.25s_ease_both] border-t border-white/6">{children}</div>
			) : null}
		</section>
	);
}
