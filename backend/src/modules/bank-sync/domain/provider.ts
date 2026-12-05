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
	/** The instance has a webhook signing secret; without it the webhook route stays disabled. */
	webhookEnabled(): boolean;
	/** Constant-time signature check over the exact raw body; fails closed without a signing secret. */
	verifyWebhook(rawBody: string, headers: Headers): boolean;
	/** Webhook payloads are hints only; null means the payload is not actionable. */
	parseWebhook(body: unknown): WebhookSignal | null;
}
