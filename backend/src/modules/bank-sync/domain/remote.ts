// Provider-neutral shapes. Every bank-sync provider maps its own API into these before anything else runs.
export type RemoteAccountKind = "BANK" | "CREDIT";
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
}
export interface RemoteConnection {
	externalId: string;
	status: string;
	institutionId: string | null;
	bankName: string | null;
	updatedAt: string | null;
	accounts: RemoteAccount[];
}
export interface RemoteBill {
	id: string;
	dueDate: string;
	closingDate?: string;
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
	pending?: boolean;
	category?: RemoteCategory;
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
	products?: string[];
}
export interface ConnectResult {
	externalId: string;
	status: string;
	authorizeUrl: string | null;
	availableAt: string | null;
}
