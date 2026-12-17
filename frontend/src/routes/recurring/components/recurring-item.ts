import { recurrenceDates } from "@zaimu/finance/recurrence";
import type { Ownable } from "@/components/sharing";
import type { FinancialAccount } from "@/lib/api";
import { getFinancialAccountDisplayName } from "@/lib/financial-account";
import type { Recurrence } from "@/lib/recurrence";
import type { RecurringListItemData } from "./types";

export function recurrenceToListItem(
	recurrence: Recurrence & Ownable,
	accounts: FinancialAccount[],
	forecastStart: string,
	monthEnd: string,
): RecurringListItemData {
	const account = accounts.find(
		account =>
			account.id ===
				(recurrence.originFinancialAccountId ?? recurrence.destinationFinancialAccountId) ||
			account.creditCard?.id === recurrence.creditCardId,
	);
	const direction =
		recurrence.movement === "INCOME"
			? "INCOME"
			: recurrence.movement === "TRANSFER"
				? "TRANSFER"
				: "EXPENSE";
	const monthlyOccurrences = recurrenceDates(recurrence, forecastStart, monthEnd).length;
	const destination = accounts.find(account => account.id === recurrence.destinationFinancialAccountId);
	return {
		...(recurrence.access && { access: recurrence.access }),
		...(recurrence.ownerId && { ownerId: recurrence.ownerId }),
		accountName: account ? getFinancialAccountDisplayName(account) : undefined,
		accountType: account?.type,
		active: recurrence.isActive,
		amount: recurrence.amount,
		dayOfMonth: recurrence.dayOfMonth ?? null,
		dayOfWeek: recurrence.dayOfWeek,
		debtSplit: recurrence.debtSplit,
		destinationAccountType: destination?.type,
		destinationName: destination ? getFinancialAccountDisplayName(destination) : undefined,
		direction,
		endDate: recurrence.endDate,
		financialAccountId: account?.id,
		id: recurrence.id,
		interval: recurrence.interval,
		monthlyAmount: monthlyOccurrences * recurrence.amount,
		monthlyOccurrences,
		movement: recurrence.movement,
		recurrence,
		startDate: recurrence.startDate,
		storeName: recurrence.storeName,
		tags: recurrence.tags,
		title: recurrence.name || recurrence.storeName || "Sem descrição",
		unit: recurrence.unit,
	};
}
