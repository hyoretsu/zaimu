import type {
	ConnectInput,
	ConnectResult,
	Institution,
	RemoteAccount,
	RemoteBill,
	RemoteConnection,
	RemotePosition,
	RemoteTransaction,
	TransactionWindow,
	WebhookSignal,
} from "./remote";

/** A document the user types to create a consent, described per country so the UI never hardcodes it. */
export interface CredentialField {
	label: string;
	/** Exact digit count; the value travels as digits only. */
	digits: number;
	/** Display mask, `0` marks a digit (e.g. `000.000.000-00`). */
	mask: string;
}
export interface CountryCredentials {
	personal: CredentialField;
	/** Document for business connections; null when the country has none. */
	business: CredentialField | null;
}

/** Contract every bank-sync system (Polp today, other countries later) implements. */
export interface BankSyncProvider {
	readonly id: string;
	readonly name: string;
	/** ISO 3166-1 alpha-2 countries served, each with the documents its consent requires. */
	readonly credentials: Readonly<Record<string, CountryCredentials>>;
	/** Instance credentials are present. */
	available(): boolean;
	institutions(): Promise<Institution[]>;
	connect(input: ConnectInput): Promise<ConnectResult>;
	connection(externalId: string): Promise<RemoteConnection>;
	revoke(externalId: string): Promise<void>;
	transactions(
		account: Pick<RemoteAccount, "id" | "kind">,
		window?: TransactionWindow | null,
	): AsyncIterable<RemoteTransaction[]>;
	/** Gross value of an aggregated investment account or current balance of a bank account; null when the provider has no reading. */
	positionBalance(account: Pick<RemoteAccount, "id">): Promise<RemotePosition | null>;
	bills(card: Pick<RemoteAccount, "id">): Promise<RemoteBill[]>;
	/** Every purchase the bank posted to one bill of the card. */
	billTransactions(
		card: Pick<RemoteAccount, "id">,
		bill: Pick<RemoteBill, "id">,
		window?: TransactionWindow | null,
	): AsyncIterable<RemoteTransaction[]>;
	/** The instance has a webhook signing secret; without it the webhook route stays disabled. */
	webhookEnabled(): boolean;
	/** Constant-time signature check over the exact raw body; fails closed without a signing secret. */
	verifyWebhook(rawBody: string, headers: Headers): boolean;
	/** Webhook payloads are hints only; null means the payload is not actionable. */
	parseWebhook(body: unknown): WebhookSignal | null;
}
