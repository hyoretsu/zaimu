/** One inbound webhook source, served at `POST /webhooks/<path segment>`. */
export interface WebhookHandler {
	/** The instance is configured to receive this webhook; otherwise the route answers 404. */
	enabled(): boolean;
	/** Provider-specific authentication over the exact raw body (signature, token...). Fails closed. */
	verify(rawBody: string, headers: Headers): boolean;
	/** Runs only after `verify`; must tolerate duplicated, delayed, reordered and unknown deliveries. */
	handle(rawBody: string): Promise<void>;
}
