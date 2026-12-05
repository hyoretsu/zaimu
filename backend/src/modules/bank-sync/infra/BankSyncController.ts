import { parsePolpWebhook } from "@zaimu/polp-api/webhooks";
import Elysia, { t } from "elysia";
import { requireUserId } from "~/modules/auth";
import {
	createConnection,
	disconnect,
	getConfiguration,
	listInstitutions,
	refreshConnection,
	saveBinding,
	supportedCountries,
} from "../application/configuration";
import { acceptWebhook } from "../application/signals";
import { startSync, syncStatus } from "../application/sync";
import {
	BindingDTO,
	ConfigurationReturn,
	CreateConnectionDTO,
	CreateConnectionReturn,
	InstitutionsReturn,
	SuccessReturn,
	SupportedCountriesReturn,
	SyncStartReturn,
	SyncStatusReturn,
	WebhookErrorReturn,
} from "./BankSyncDTO";
import { findProvider } from "./providers";

export const BankSyncController = new Elysia({ prefix: "/bank-sync" })
	.get("/", async ({ request }) => getConfiguration(await requireUserId(request)), {
		detail: { operationId: "getBankSync" },
		response: ConfigurationReturn,
	})
	// Public: guests and the settings menu need to know whether the user's country has bank sync at all.
	.get("/countries", () => ({ countries: supportedCountries() }), {
		detail: { operationId: "getBankSyncCountries" },
		response: SupportedCountriesReturn,
	})
	.get(
		"/providers/:provider/institutions",
		async ({ request, params }) => listInstitutions(await requireUserId(request), params.provider),
		{
			detail: { operationId: "getBankSyncProvidersByProviderInstitutions" },
			response: InstitutionsReturn,
		},
	)
	.post("/connections", async ({ request, body }) => createConnection(await requireUserId(request), body), {
		body: CreateConnectionDTO,
		detail: { operationId: "postBankSyncConnections" },
		response: CreateConnectionReturn,
	})
	.post(
		"/connections/:id/refresh",
		async ({ request, params }) => refreshConnection(await requireUserId(request), params.id),
		{
			detail: { operationId: "postBankSyncConnectionsByIdRefresh" },
			response: ConfigurationReturn,
		},
	)
	.put(
		"/connections/:id/bindings",
		async ({ request, params, body }) => {
			await saveBinding(await requireUserId(request), params.id, body);
			return { success: true };
		},
		{
			body: BindingDTO,
			detail: { operationId: "putBankSyncConnectionsByIdBindings" },
			response: SuccessReturn,
		},
	)
	.delete(
		"/connections/:id",
		async ({ request, params }) => {
			await disconnect(await requireUserId(request), params.id);
			return { success: true };
		},
		{ detail: { operationId: "deleteBankSyncConnectionsById" }, response: SuccessReturn },
	)
	.delete(
		"/",
		async ({ request }) => {
			await disconnect(await requireUserId(request));
			return { success: true };
		},
		{ detail: { operationId: "deleteBankSync" }, response: SuccessReturn },
	)
	.post("/sync", async ({ request, body }) => startSync(await requireUserId(request), body.force), {
		body: t.Object({ force: t.Optional(t.Boolean()) }),
		detail: { operationId: "postBankSyncSync" },
		response: SyncStartReturn,
	})
	.get("/sync", async ({ request, query }) => syncStatus(await requireUserId(request), query.runId), {
		detail: { operationId: "getBankSyncSync" },
		query: t.Object({ runId: t.Optional(t.String({ maxLength: 36 })) }),
		response: SyncStatusReturn,
	})
	// Public: authenticated by the HMAC-SHA256 `X-Webhook-Signature` over the raw body, so the body arrives as
	// text and is only parsed (against the @zaimu/polp-api/webhooks schemas) after the signature matches.
	// The payload is a hint, never trusted data. Undocumented or unconsumed events are acknowledged and ignored.
	.post(
		"/webhooks/polp",
		async ({ body, request, set }) => {
			const provider = findProvider("POLP");
			if (!provider?.available() || !provider.webhookEnabled()) {
				set.status = 404;
				return { error: "Não encontrado" };
			}
			if (!provider.verifyWebhook(body, request.headers)) {
				set.status = 401;
				return { error: "Assinatura inválida" };
			}
			const payload = parsePolpWebhook(body);
			if (payload) await acceptWebhook(provider, payload);
			return { success: true };
		},
		{
			body: t.String({ maxLength: 16_384 }),
			detail: { hide: true, operationId: "postBankSyncWebhooksPolp" },
			parse: "text",
			response: {
				200: SuccessReturn,
				401: WebhookErrorReturn,
				404: WebhookErrorReturn,
			},
		},
	);
