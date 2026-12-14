import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { LuCalendarDays, LuCalendarRange, LuCircleAlert, LuClock3 } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { Card } from "@/components/ui/Card";
import type { RecurringGroup, RecurringGroupId } from "./recurring-groups";
import type { RecurringListItemData } from "./types";

const groupVisuals: Record<
	RecurringGroupId,
	{ color: string; icon: IconType; label: (month: string) => string }
> = {
	attention: { color: "#fda4af", icon: LuCircleAlert, label: () => "Precisam de atenção" },
	later: { color: "#a3a3b4", icon: LuCalendarRange, label: () => "Depois" },
	month: { color: "#c4c4d2", icon: LuCalendarDays, label: month => `Ainda em ${month}` },
	week: { color: "#fcd34d", icon: LuClock3, label: () => "Próximos 7 dias" },
};

/** Labeled block of rows sharing an urgency, with its count and signed total per occurrence. */
export function RecurringGroupSection({
	group,
	month,
	renderItem,
}: {
	group: RecurringGroup;
	/** Current month name, for "Ainda em dezembro". */
	month: string;
	renderItem: (item: RecurringListItemData, index: number) => ReactNode;
}) {
	const visual = groupVisuals[group.id];
	const Icon = visual.icon;
	const totals = group.items
		.filter(item => item.direction !== "TRANSFER")
		.map(item => ({
			amount: item.direction === "EXPENSE" ? -item.amount : item.amount,
			currency: item.recurrence?.currency ?? "BRL",
		}));
	return (
		<section aria-label={visual.label(month)} className="flex flex-col gap-2">
			<div className="flex items-center gap-2 px-1">
				<Icon aria-hidden="true" className="size-3.5" style={{ color: visual.color }} />
				<h2
					className="m-0 text-[13px] font-bold tracking-[.06em] uppercase"
					style={{ color: visual.color }}
				>
					{visual.label(month)}
				</h2>
				<span className="text-[12.5px] text-[#75758a]">{group.items.length}</span>
				<span aria-hidden="true" className="h-px flex-1 bg-white/6" />
				{totals.length ? (
					<span className="text-[12.5px] font-semibold text-[#a3a3b4] tabular-nums">
						<PreferredMoneyAmount values={totals} />
					</span>
				) : null}
			</div>
			<Card className="gap-0 rounded-[22px] py-0" variant="glass">
				{group.items.map(renderItem)}
			</Card>
		</section>
	);
}
