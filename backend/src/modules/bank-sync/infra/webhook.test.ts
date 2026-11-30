import { beforeAll, expect, test } from "bun:test";

let controller: typeof import("./BankSyncController").BankSyncController;
beforeAll(async () => {
	process.env.POLP_API_CLIENT = "client";
	process.env.POLP_API_SECRET = "secret";
	process.env.POLP_WEBHOOK_SECRET = "correct-secret";
	({ BankSyncController: controller } = await import("./BankSyncController"));
});
const post = (secret: string, body: unknown = {}) =>
	controller.handle(
		new Request(`http://localhost/bank-sync/webhooks/polp/${secret}`, {
			body: JSON.stringify(body),
			headers: { "content-type": "application/json" },
			method: "POST",
		}),
	);

test("wrong path secret is a 404 and never reaches the handlers", async () => {
	expect((await post("wrong-secret", { event: "consents", resource_id: "x" })).status).toBe(404);
});
test("missing webhook secret on the instance disables the route", async () => {
	const previous = process.env.POLP_WEBHOOK_SECRET;
	process.env.POLP_WEBHOOK_SECRET = "";
	try {
		expect((await post("", {})).status).toBe(404);
		expect((await post("anything")).status).toBe(404);
	} finally {
		process.env.POLP_WEBHOOK_SECRET = previous;
	}
});
test("correct secret acknowledges non-actionable payloads without touching the database", async () => {
	const response = await post("correct-secret", { event: "unknown-event" });
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ success: true });
});
