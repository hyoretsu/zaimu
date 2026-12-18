import type { CardNetwork } from "@zaimu/finance/card-identity";

// Provider-neutral shapes. Every bank-sync provider maps its own API into these before anything else runs.
export type RemoteAccountKind = "BANK" | "CREDIT" | "INVESTMENT";
/** Id prefix of the synthetic account that aggregates a consent's fixed-income positions. */
export const FIXED_INCOME_ACCOUNT_PREFIX = "fixed-income:";
export type RemoteCategory = "YIELD" | "PAYMENT" | "CHARGE" | "REFUND" | null;

export interface Institution {
	id: string;
	name: string;
	logoUrl: string | null;
	status: string;
	type: "PERSONAL" | "BUSINESS" | "BOTH";
}
export interface RemoteAccount {
	id: string;
	name: string;
	kind: RemoteAccountKind;
	currencyCode: string;
	/** Credit cards only: the card network and the last four digits the bank reports, when it does. */
	cardNetwork?: CardNetwork | null;
	lastFourDigits?: string | null;
	/** Bank accounts only: the branch code and account number the bank reports, when it does. */
	branchCode?: string | null;
	accountNumber?: string | null;
}
export interface RemoteConnection {
	externalId: string;
	status: string;
	institutionId: string | null;
	bankName: string | null;
	updatedAt: string | null;
	accounts: RemoteAccount[];
}
/** Aggregated position value; `date` is the calendar day of the freshest reading in the provider's country. */
export interface RemotePosition {
	amount: string;
	currencyCode: string;
	date: string;
}
export interface RemoteBill {
	id: string;
	dueDate: string;
	closingDate?: string;
	/** Total the bank charges on the bill, in the card's currency. */
	totalAmount?: number;
}
// Signed amount: positive credits an account / charges a card, negative debits an account / refunds a card.
export interface RemoteTransaction {
	id: string;
	provider: string;
	accountId: string;
	date: string;
	amount: number;
	description: string;
	currencyCode?: string;
	/** The provider lost the purchase's original currency: `amount` is what the card was charged, in `currencyCode`. */
	currencyUnknown?: boolean;
	/** Foreign purchase: what the bank actually charged the card, in `billedCurrency` (absolute value). */
	billedAmount?: number;
	billedCurrency?: string;
	pending?: boolean;
	category?: RemoteCategory;
	/** Provider's spending category (e.g. FOOD_AND_DRINK_FAST_FOOD); distinct from `category`, which drives the operation. */
	categoryRef?: string | null;
	/** Standardised establishment/company name the provider resolved for the other side of the transaction. */
	counterpartyName?: string | null;
	installmentNumber?: number;
	totalInstallments?: number;
	totalAmount?: number;
	purchaseDate?: string;
	purchaseTime?: string;
	billId?: string | null;
}
export interface TransactionWindow {
	fromUpdatedAt?: string;
	toUpdatedAt?: string;
	fromDate?: string;
	toDate?: string;
}
export type WebhookKind =
	| "consents"
	| "accounts"
	| "credit_cards"
	| "bank_fixed_incomes"
	| "credit_fixed_incomes"
	| "bills"
	| "accounts.transactions"
	| "credit_cards.transactions";
export interface WebhookSignal {
	provider: string;
	kind: WebhookKind;
	resourceId: string;
	window: TransactionWindow | null;
}
export interface ConnectInput {
	institutionId: string;
	taxId: string;
	businessTaxId?: string | null;
}
export interface ConnectResult {
	externalId: string;
	status: string;
	authorizeUrl: string | null;
	availableAt: string | null;
}
