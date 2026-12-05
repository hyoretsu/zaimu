import { describe, expect, test } from "bun:test";
import { signPolpWebhook, verifyPolpWebhook } from "./signature";

const body =
	'{"event":"consents","resource":"consents","resource_id":"bb0e8400-e29b-41d4-a716-446655440006"}';
const secret = "wK8mXq2rNvTpLjYsAeBdCfHgIoUz3456";

describe("verifyPolpWebhook", () => {
	test("accepts the HMAC-SHA256 of the exact raw body", () => {
		const signature = signPolpWebhook(body, secret);
		expect(signature).toMatch(/^sha256=[0-9a-f]{64}$/);
		expect(verifyPolpWebhook(body, signature, secret)).toBe(true);
		expect(verifyPolpWebhook(new TextEncoder().encode(body), signature, secret)).toBe(true);
	});
	test("rejects a body that differs only in serialization", () => {
		const signature = signPolpWebhook(body, secret);
		expect(verifyPolpWebhook(JSON.stringify(JSON.parse(body), null, 1), signature, secret)).toBe(false);
	});
	test("rejects wrong secrets, malformed or missing headers and fails closed without a secret", () => {
		const signature = signPolpWebhook(body, secret);
		expect(verifyPolpWebhook(body, signPolpWebhook(body, "other"), secret)).toBe(false);
		expect(verifyPolpWebhook(body, signature.slice("sha256=".length), secret)).toBe(false);
		expect(verifyPolpWebhook(body, "sha256=abc", secret)).toBe(false);
		expect(verifyPolpWebhook(body, `sha256=${"z".repeat(64)}`, secret)).toBe(false);
		expect(verifyPolpWebhook(body, null, secret)).toBe(false);
		expect(verifyPolpWebhook(body, signature, "")).toBe(false);
		expect(verifyPolpWebhook(body, signature, null)).toBe(false);
	});
});
