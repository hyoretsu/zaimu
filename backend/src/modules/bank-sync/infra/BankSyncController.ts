import Elysia, { t } from "elysia";
import { requireUserId } from "~/modules/auth";
import {
	createConnection,
	disconnect,
	getConfiguration,
	listInstitutions,
	refreshConnection,
	saveBinding,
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
	SyncStartReturn,
	SyncStatusReturn,
} from "./BankSyncDTO";
import { findProvider } from "./providers";

export const BankSyncController = new Elysia({ prefix: "/bank-sync" })
	.get("/", async ({ request }) => getConfiguration(await requireUserId(request)), {
		detail: { operationId: "getBankSync" },
		response: ConfigurationReturn,
	})
	.get(
		"/providers/:provider/institutions",
		async ({ request, params }) => {
			await requireUserId(request);
			return listInstitutions(params.provider);
		},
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
	// Public: authenticated only by the unguessable path secret. The payload is a hint, never trusted data.
	.post(
		"/webhooks/polp/:secret",
		async ({ params, body, set }) => {
			const provider = findProvider("POLP");
			if (!provider?.available() || !provider.verifyWebhookSecret(params.secret)) {
				set.status = 404;
				return { error: "Não encontrado" };
			}
			await acceptWebhook(provider, body);
			return { success: true };
		},
		{
			body: t.Any(),
			detail: { hide: true, operationId: "postBankSyncWebhooksPolpBySecret" },
			params: t.Object({ secret: t.String({ maxLength: 200 }) }),
		},
	);
