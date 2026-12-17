import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { POLP_SIGNATURE_HEADER, verifyPolpWebhook } from "@zaimu/polp-api/webhooks";
import type { WebhookQueueMessage } from "../modules/webhooks/domain/WebhookQueueMessage";

/**
 * Edge receiver for inbound webhooks, deployed as an AWS Lambda (Function URL or API Gateway HTTP API, payload
 * v2). It authenticates the delivery and parks it in SQS; nothing else, so a slow or down API, database or broker
 * never costs a webhook. The worker drains the queue (`WebhookQueueConsumer`) through the same `WebhookHandler`s
 * the API route uses. Bundled by `bun run export` into `out/lambda/webhooks/index.mjs`.
 *
 * Env: `WEBHOOK_QUEUE_URL`, `POLP_WEBHOOK_SECRET`, optional `AWS_REGION` (set by Lambda).
 */
const MAX_BODY_BYTES = 16_384;

interface SourceConfig {
	/** Headers copied into the queue message (lowercased). */
	headers: string[];
	verify(body: string, headers: Record<string, string | undefined>): boolean;
}
const sources: Record<string, SourceConfig> = {
	polp: {
		headers: [POLP_SIGNATURE_HEADER],
		verify: (body, headers) =>
			verifyPolpWebhook(body, headers[POLP_SIGNATURE_HEADER], process.env.POLP_WEBHOOK_SECRET),
	},
};

export interface WebhookEvent {
	body?: string | null;
	headers?: Record<string, string | undefined>;
	isBase64Encoded?: boolean;
	rawPath?: string;
}
export interface WebhookResult {
	body: string;
	headers: { "content-type": "application/json" };
	statusCode: number;
}
const respond = (statusCode: number, body: object): WebhookResult => ({
	body: JSON.stringify(body),
	headers: { "content-type": "application/json" },
	statusCode,
});

export const createWebhookReceiver =
	(send: (message: WebhookQueueMessage) => Promise<void>, now = () => new Date()) =>
	async (event: WebhookEvent): Promise<WebhookResult> => {
		const source = (event.rawPath ?? "").split("/").filter(Boolean).pop() ?? "";
		const config = Object.hasOwn(sources, source) ? sources[source] : null;
		if (!config) return respond(404, { error: "Não encontrado" });
		const raw = event.body ?? "";
		const body = event.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;
		if (Buffer.byteLength(body) > MAX_BODY_BYTES) return respond(413, { error: "Corpo grande demais" });
		const headers = Object.fromEntries(
			Object.entries(event.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]),
		);
		if (!config.verify(body, headers)) return respond(401, { error: "Assinatura inválida" });
		try {
			await send({
				body,
				headers: Object.fromEntries(
					config.headers.flatMap(name => (headers[name] ? [[name, headers[name] as string]] : [])),
				),
				receivedAt: now().toISOString(),
				source,
			});
		} catch {
			// Not acknowledged: the sender's retry is the only copy left.
			return respond(503, { error: "Fila indisponível" });
		}
		return respond(200, { success: true });
	};

let client: SQSClient | undefined;
export const handler = createWebhookReceiver(async message => {
	const queueUrl = process.env.WEBHOOK_QUEUE_URL;
	if (!queueUrl) throw new Error("WEBHOOK_QUEUE_URL is not set");
	client ??= new SQSClient({});
	await client.send(new SendMessageCommand({ MessageBody: JSON.stringify(message), QueueUrl: queueUrl }));
});
