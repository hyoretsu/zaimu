import Elysia, { t } from "elysia";
import { webhookHandlers } from "./handlers";

const WebhookAckReturn = t.Object({ success: t.Boolean() });
const WebhookErrorReturn = t.Object({ error: t.String() });

/**
 * Public entry point for every inbound webhook. The source is the path segment (not a header: providers can't
 * always send custom headers and a header would not authenticate anything). The body arrives as raw text so each
 * handler verifies its own signature over the exact bytes before anything is parsed.
 */
export const WebhooksController = new Elysia({ prefix: "/webhooks" }).post(
	"/:provider",
	async ({ body, params, request, set }) => {
		const handler = Object.hasOwn(webhookHandlers, params.provider)
			? webhookHandlers[params.provider]
			: null;
		if (!handler?.enabled()) {
			set.status = 404;
			return { error: "Não encontrado" };
		}
		if (!handler.verify(body, request.headers)) {
			set.status = 401;
			return { error: "Assinatura inválida" };
		}
		await handler.handle(body);
		return { success: true };
	},
	{
		body: t.String({ maxLength: 16_384 }),
		detail: { hide: true, operationId: "postWebhooksByProvider" },
		params: t.Object({ provider: t.String({ maxLength: 40 }) }),
		parse: "text",
		response: { 200: WebhookAckReturn, 401: WebhookErrorReturn, 404: WebhookErrorReturn },
	},
);
