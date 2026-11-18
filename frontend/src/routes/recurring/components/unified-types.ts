import type { RecurrenceMovement, RecurrenceUnit } from "@zaimu/finance/recurrence";
export interface UnifiedRecurringDraft {
	name: string;
	amount: string;
	currency: string;
	currencyExplicit: boolean;
	installments: string;
	movement: RecurrenceMovement;
	unit: RecurrenceUnit;
	interval: string;
	dayOfMonth: string;
	dayOfWeek: string;
	startDate: string;
	endDate: string;
	originFinancialAccountId: string;
	destinationFinancialAccountId: string;
	creditCardId: string;
	storeName: string;
	tagIds: string[];
	/** Owner a new recurrence is created for; `""` (or absent) is the signed-in user. */
	ownerId?: string;
}
export const movementLabels: Record<RecurrenceMovement, string> = {
	CARD_PAYMENT: "Pagamento do cartão",
	CARD_PURCHASE: "Compra no cartão",
	EXPENSE: "Saída",
	INCOME: "Entrada",
	TRANSFER: "Transferência",
};
export const unitLabels: Record<RecurrenceUnit, string> = {
	DAY: "dias",
	MONTH: "meses",
	WEEK: "semanas",
	YEAR: "anos",
};
export const unitSingularLabels: Record<RecurrenceUnit, string> = {
	DAY: "dia",
	MONTH: "mês",
	WEEK: "semana",
	YEAR: "ano",
};
export const scheduleLabel = (unit: RecurrenceUnit, interval: number) =>
	`A cada ${interval} ${interval === 1 ? unitSingularLabels[unit] : unitLabels[unit]}`;
