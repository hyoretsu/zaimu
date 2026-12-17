/**
 * Contract between the Lambda edge receiver (`src/lambda/webhooks.ts`) and the worker consumer. Kept free of
 * imports: the Lambda bundle must not drag the application in.
 */
export interface WebhookQueueMessage {
	/** Path segment of `/webhooks/<source>`; selects the `WebhookHandler`. */
	source: string;
	/** The exact raw body that was signed. */
	body: string;
	/** Only the headers the source's `verify` reads, lowercased. */
	headers: Record<string, string>;
	receivedAt: string;
}

export const parseWebhookQueueMessage = (raw: string): WebhookQueueMessage | null => {
	try {
		const value = JSON.parse(raw) as Partial<WebhookQueueMessage> | null;
		if (!value || typeof value.source !== "string" || typeof value.body !== "string") return null;
		const headers: Record<string, string> = {};
		for (const [name, header] of Object.entries(value.headers ?? {}))
			if (typeof header === "string") headers[name.toLowerCase()] = header;
		return {
			body: value.body,
			headers,
			receivedAt: String(value.receivedAt ?? ""),
			source: value.source,
		};
	} catch {
		return null;
	}
};
