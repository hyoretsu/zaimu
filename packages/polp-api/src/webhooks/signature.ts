import { createHmac, timingSafeEqual } from "node:crypto";

/** https://polp.com.br/docs/webhooks/signed */
export const POLP_SIGNATURE_HEADER = "x-webhook-signature";
const PREFIX = "sha256=";
const HEX_DIGEST = /^[0-9a-f]{64}$/i;

export const signPolpWebhook = (rawBody: string | Uint8Array, secret: string) =>
	`${PREFIX}${createHmac("sha256", secret).update(rawBody).digest("hex")}`;

/**
 * Constant-time check of `X-Webhook-Signature: sha256=<hex>` = HMAC-SHA256(raw body, signing secret).
 * The body must be the exact bytes received, never a re-serialized object. Fails closed without a secret.
 */
export function verifyPolpWebhook(
	rawBody: string | Uint8Array,
	signature: string | null | undefined,
	secret: string | null | undefined,
): boolean {
	if (!secret || !signature?.startsWith(PREFIX)) return false;
	const received = signature.slice(PREFIX.length).trim();
	if (!HEX_DIGEST.test(received)) return false;
	const expected = createHmac("sha256", secret).update(rawBody).digest();
	return timingSafeEqual(Buffer.from(received.toLowerCase(), "hex"), expected);
}
