import type { ReactNode } from "react";
import { LuChevronDown, LuChevronUp, LuEyeOff } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { AuroraTile } from "@/components/ui/GlassDialog";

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
		<Card className="gap-0 rounded-[22px] py-0" role="region" variant="glass">
			<Button
				aria-expanded={expanded}
				aria-label={actionLabel}
				className="h-auto w-full justify-start gap-3 rounded-none border-0 px-[18px] py-4 text-left font-normal whitespace-normal text-[#f4f4f8] hover:bg-white/2"
				onClick={onClick}
				variant="ghost"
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
			</Button>
			{expanded && children ? (
				<div className="[animation:zgRise_.25s_ease_both] border-t border-white/6">{children}</div>
			) : null}
		</Card>
	);
}
