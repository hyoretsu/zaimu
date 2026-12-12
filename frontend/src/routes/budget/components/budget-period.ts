import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { MonthlyBudget } from "@/lib/monthly-budget-service";

const monthDate = (month: string) => new Date(`${month}-01T12:00:00`);

/** "dezembro de 2026" */
export const budgetMonthLabel = (month: string) =>
	format(monthDate(month), "MMMM 'de' yyyy", { locale: ptBR });

const shortMonth = (month: string) => format(monthDate(month), "MMM/yyyy", { locale: ptBR });

/** Validity worth showing on the list: an end month or a start still to come. Open-ended plans return nothing. */
export function budgetPeriodLabel(
	item: Pick<MonthlyBudget, "endMonth" | "startMonth">,
	currentMonth: string,
): string | undefined {
	if (item.endMonth)
		return `${item.endMonth < currentMonth ? "Encerrado em" : "Até"} ${shortMonth(item.endMonth)}`;
	return item.startMonth > currentMonth ? `A partir de ${shortMonth(item.startMonth)}` : undefined;
}
