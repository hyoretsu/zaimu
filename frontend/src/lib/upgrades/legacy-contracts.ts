import type { DebtSplit } from "../api";

/** Tags used to be category rows referenced by id; kept only to read old local data. */
export interface LegacyTag {
	color?: null | string;
	icon?: null | string;
	id: string;
	name: string;
}
export interface LegacyCategory extends LegacyTag {
	parentId?: null | string;
	userId?: string;
}
export interface Salary {
	id: string;
	userId: string;
	financialAccountId?: string | null;
	source: string;
	amount: number;
	frequency: "DAILY" | "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "YEARLY";
	payDay: number;
	dayOfWeek?: number | null;
	startDate: string;
	autoGenerateFrom: string;
	endDate?: string | null;
	isActive: boolean;
	categoryId?: string;
	tagIds?: string[];
	tags?: LegacyTag[];
}

export interface Subscription {
	id: string;
	userId: string;
	name: string;
	amount: number;
	debtSplit?: DebtSplit | null;
	billingDay: number;
	dayOfWeek?: number | null;
	frequency: "DAILY" | "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "YEARLY";
	paymentMethod: "DEBIT" | "CREDIT" | "PIX" | "CASH" | "TRANSFER" | "BOLETO";
	financialAccountId?: string | null;
	storeName?: string | null;
	startDate: string;
	endDate?: string | null;
	isActive: boolean;
	categoryId?: string;
	tagIds?: string[];
	tags?: LegacyTag[];
}

export interface RecurringPayment {
	id: string;
	userId: string;
	name: string;
	amount: number;
	debtSplit?: DebtSplit | null;
	frequency: "DAILY" | "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "YEARLY";
	dayOfMonth?: number;
	dayOfWeek?: number | null;
	startDate: string;
	endDate?: string | null;
	categoryId?: string;
	paymentMethod: "DEBIT" | "CREDIT" | "PIX" | "CASH" | "TRANSFER" | "BOLETO";
	financialAccountId?: string | null;
	storeName?: string | null;
	isActive: boolean;
	createdAt: string;
	updatedAt: string;
	category?: string;
	tagIds?: string[];
	tags?: LegacyTag[];
	day?: number;
	type?: "INCOME" | "EXPENSE";
}

export interface Debt {
	id: string;
	userId: string;
	personName: string;
	amount: number;
	description?: string;
	isOwedToMe: boolean;
	date?: string;
	dueDate?: string;
	isPaid: boolean;
	paidDate?: string;
	personId?: string;
}
