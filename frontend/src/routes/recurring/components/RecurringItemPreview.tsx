import { AuroraTile } from "@/components/ui/GlassDialog";
import { getLocalDateKey } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { directionVisuals } from "./direction-visuals";
import { getRecurrenceScheduleSummary } from "./recurrence-schedule";
import { formatNextOccurrence, nextOccurrence } from "./recurring-groups";
import type { RecurringListItemData } from "./types";
import { scheduleLabel } from "./unified-types";

/** Card naming the recurrence a dialog acts on: direction tile, next date, schedule and amount. */
export function RecurringItemPreview({ item }: { item: RecurringListItemData }) {
	const today = getLocalDateKey();
	const visual = directionVisuals[item.direction];
	const Icon = visual.icon;
	const next = nextOccurrence(item, today);
	const summary = getRecurrenceScheduleSummary(
		item.unit ?? "MONTH",
		item.startDate,
		item.dayOfMonth ?? null,
		item.dayOfWeek,
	);
	const meta = [scheduleLabel(item.unit ?? "MONTH", item.interval ?? 1), summary]
		.filter(Boolean)
		.join(" · ");
	return (
		<div className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-white/8 bg-white/[.035] p-3.5">
			<AuroraTile size={40}>
				<Icon className="size-[17px]" style={{ color: visual.color }} />
			</AuroraTile>
			<div className="min-w-0">
				<p className="m-0 truncate text-[15px] font-semibold text-[#f4f4f8]">{item.title}</p>
				<p className="m-0 mt-0.5 truncate text-[12.5px] text-[#8b8b9e]">
					{next ? `Próxima: ${formatNextOccurrence(next, today)} · ` : ""}
					{meta}
				</p>
			</div>
			<p
				className="m-0 text-[15px] font-bold whitespace-nowrap tabular-nums"
				style={{ color: item.direction === "TRANSFER" ? "#e4e4ee" : visual.color }}
			>
				{item.direction === "INCOME" ? "+" : item.direction === "EXPENSE" ? "−" : ""}
				{createCurrencyFormatter(item.recurrence?.currency ?? "BRL").format(item.amount)}
			</p>
		</div>
	);
}
