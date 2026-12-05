import { beforeAll, expect, test } from "bun:test";
import { signPolpWebhook } from "@zaimu/polp-api/webhooks";

let controller: typeof import("./BankSyncController").BankSyncController;
beforeAll(async () => {
	process.env.POLP_API_CLIENT = "client";
	process.env.POLP_API_SECRET = "secret";
	process.env.POLP_WEBHOOK_SECRET = "signing-secret";
	({ BankSyncController: controller } = await import("./BankSyncController"));
});
const post = (raw: string, signature?: string | null) =>
	controller.handle(
		new Request("http://localhost/bank-sync/webhooks/polp", {
			body: raw,
			headers: {
				"content-type": "application/json",
				...(signature ? { "x-webhook-signature": signature } : {}),
			},
			method: "POST",
		}),
	);
const consent = JSON.stringify({ event: "consents", resource: "consents", resource_id: "x" });

test("missing or wrong signatures are 401 and never reach the handlers", async () => {
	expect((await post(consent)).status).toBe(401);
	expect((await post(consent, signPolpWebhook(consent, "wrong-secret"))).status).toBe(401);
	expect((await post(`${consent} `, signPolpWebhook(consent, "signing-secret"))).status).toBe(401);
});
test("the secret is no longer accepted in the path", async () => {
	const response = await controller.handle(
		new Request("http://localhost/bank-sync/webhooks/polp/signing-secret", { method: "POST" }),
	);
	expect(response.status).toBe(404);
});
test("missing signing secret on the instance disables the route", async () => {
	const previous = process.env.POLP_WEBHOOK_SECRET;
	process.env.POLP_WEBHOOK_SECRET = "";
	try {
		expect((await post(consent, signPolpWebhook(consent, ""))).status).toBe(404);
	} finally {
		process.env.POLP_WEBHOOK_SECRET = previous;
	}
});
test("signed unknown or unconsumed events are acknowledged without touching the database", async () => {
	for (const raw of [
		JSON.stringify({ event: "unknown-event" }),
		JSON.stringify({ event: "funds", query_parameters: "", resource: "consents", resource_id: "x" }),
		"not json",
	]) {
		const response = await post(raw, signPolpWebhook(raw, "signing-secret"));
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ success: true });
	}
});
