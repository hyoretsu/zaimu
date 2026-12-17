import { describe, expect, test } from "bun:test";
import { signPolpWebhook } from "@zaimu/polp-api/webhooks";
import type { WebhookQueueMessage } from "../modules/webhooks/domain/WebhookQueueMessage";
import { createWebhookReceiver } from "./webhooks";

process.env.POLP_WEBHOOK_SECRET = "secret";
const body = JSON.stringify({ event: "accounts", resource: "consents", resource_id: "x" });
const at = () => new Date("2026-01-01T00:00:00.000Z");

const setup = (fail = false) => {
	const sent: WebhookQueueMessage[] = [];
	const receive = createWebhookReceiver(async message => {
		if (fail) throw new Error("sqs down");
		sent.push(message);
	}, at);
	return { receive, sent };
};
const event = (over: Record<string, unknown> = {}) => ({
	body,
	headers: { "X-Webhook-Signature": signPolpWebhook(body, "secret") },
	rawPath: "/webhooks/polp",
	...over,
});

describe("webhook edge receiver", () => {
	test("queues a signed delivery and acknowledges it", async () => {
		const { receive, sent } = setup();
		expect((await receive(event())).statusCode).toBe(200);
		expect(sent).toEqual([
			{
				body,
				headers: { "x-webhook-signature": signPolpWebhook(body, "secret") },
				receivedAt: "2026-01-01T00:00:00.000Z",
				source: "polp",
			},
		]);
	});

	test("decodes a base64 body before verifying", async () => {
		const { receive, sent } = setup();
		const result = await receive(
			event({ body: Buffer.from(body).toString("base64"), isBase64Encoded: true }),
		);
		expect(result.statusCode).toBe(200);
		expect(sent[0]?.body).toBe(body);
	});

	test("rejects bad signatures, unknown sources and oversized bodies without queueing", async () => {
		const { receive, sent } = setup();
		expect((await receive(event({ headers: {} }))).statusCode).toBe(401);
		expect((await receive(event({ body: `${body} ` }))).statusCode).toBe(401);
		expect((await receive(event({ rawPath: "/webhooks/other" }))).statusCode).toBe(404);
		expect((await receive(event({ body: "x".repeat(20_000) }))).statusCode).toBe(413);
		expect(sent).toEqual([]);
	});

	test("answers 5xx when the queue is unavailable so the sender retries", async () => {
		expect((await setup(true).receive(event())).statusCode).toBe(503);
	});
});
