import { parsePolpWebhook } from "@zaimu/polp-api/webhooks";
import type { WebhookHandler } from "~/modules/webhooks/domain/WebhookHandler";
import { acceptWebhook } from "../application/signals";
import { findProvider } from "./providers";

/**
 * Polp signs each delivery with HMAC-SHA256 (`X-Webhook-Signature`) over the raw body; only then is the body
 * validated against the @zaimu/polp-api/webhooks schemas. The payload is a hint, never trusted data:
 * undocumented or unconsumed events are acknowledged and ignored.
 */
export const polpWebhookHandler: WebhookHandler = {
	enabled: () => {
		const provider = findProvider("POLP");
		return Boolean(provider?.available() && provider.webhookEnabled());
	},
	handle: async rawBody => {
		const provider = findProvider("POLP");
		const payload = parsePolpWebhook(rawBody);
		if (provider && payload) await acceptWebhook(provider, payload);
	},
	verify: (rawBody, headers) => findProvider("POLP")?.verifyWebhook(rawBody, headers) ?? false,
};
