import type { IconType } from "react-icons";
import { LuCircleDashed, LuCreditCard, LuPiggyBank, LuTag, LuType } from "react-icons/lu";
import { createCurrencyFormatter } from "@/lib/format-currency";
import type { MonthlyBudget } from "@/lib/monthly-budget-service";

export const budgetMoney = (amount: number, currency: string) =>
	createCurrencyFormatter(currency).format(amount);

/** Name and icon of each planning category. */
export const budgetSources: Record<MonthlyBudget["source"], { icon: IconType; label: string }> = {
	CUSTOM: { icon: LuType, label: "Título" },
	RESERVE: { icon: LuPiggyBank, label: "Reserva" },
	STATEMENTS: { icon: LuCreditCard, label: "Faturas" },
	TAG: { icon: LuTag, label: "Etiqueta" },
	UNCATEGORIZED: { icon: LuCircleDashed, label: "Sem categoria" },
};
/** Order in which the form offers the categories. */
export const budgetSourceOrder = ["STATEMENTS", "TAG", "CUSTOM", "RESERVE", "UNCATEGORIZED"] as const;

/** "Etiqueta · Casa" for tag plans, or only the category for the others. */
export const budgetCategoryLabel = (item: Pick<MonthlyBudget, "source" | "tag">) =>
	budgetSources[item.source].label + (item.tag ? ` · ${item.tag}` : "");

/** What identifies a plan on screen: its name or, without one, its category and tag. */
export const budgetLabel = (item: Pick<MonthlyBudget, "name" | "source" | "tag">) =>
	item.name || budgetCategoryLabel(item);
