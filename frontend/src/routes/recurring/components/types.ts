import type { DebtSplit, FinancialAccount } from "@/lib/api";
import type { Recurrence } from "@/lib/recurrence";

export type RecurringSource = "recurring";
export type RecurringDirection = "INCOME" | "EXPENSE" | "TRANSFER";

export interface RecurringListItemData {
	/** Present only on other people's records; absent means the signed-in user's own. */
	access?: "EDIT" | "OWNER" | "VIEW";
	ownerId?: string;
	recurrence?: Recurrence;
	financialAccountId?: string;
	destinationName?: string;
	destinationAccountType?: FinancialAccount["type"];
	accountName?: string;
	accountType?: FinancialAccount["type"];
	active: boolean;
	amount: number;
	day?: number | null;
	dayOfMonth?: number | null;
	unit?: Recurrence["unit"];
	interval?: number;
	movement?: Recurrence["movement"];
	dayOfWeek?: number | null;
	debtSplit?: DebtSplit | null;
	direction: RecurringDirection;
	frequency?: string;
	id: string;
	monthlyAmount: number;
	/** Occurrences between today and the end of the month, behind `monthlyAmount`. */
	monthlyOccurrences?: number;
	endDate?: string | null;
	paymentMethod?: "DEBIT" | "CREDIT" | "PIX" | "CASH" | "TRANSFER" | "BOLETO";
	storeName?: string | null;
	source?: string;
	startDate: string;
	tags?: string[];
	title: string;
}
