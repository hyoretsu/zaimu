import type {
	ConnectInput,
	ConnectResult,
	Institution,
	RemoteAccount,
	RemoteBill,
	RemoteConnection,
	RemoteTransaction,
	TransactionWindow,
	WebhookSignal,
} from "./remote";

/** Contract every bank-sync system (Polp today, other countries later) implements. */
export interface BankSyncProvider {
	readonly id: string;
	readonly name: string;
	readonly countries: string[];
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
	bills(card: Pick<RemoteAccount, "id">): Promise<RemoteBill[]>;
	/** Constant-time check of the secret embedded in the webhook path. */
	verifyWebhookSecret(secret: string): boolean;
	/** Webhook payloads are hints only; null means the payload is not actionable. */
	parseWebhook(body: unknown): WebhookSignal | null;
}
