import Elysia, { t } from "elysia";
import { requireUserId } from "~/modules/auth";
import {
	createConnection,
	disconnect,
	getConfiguration,
	listInstitutions,
	reauthorizeConnection,
	refreshConnection,
	saveBinding,
	supportedCountries,
} from "../application/configuration";
import { previewCardCalendar, previewRemoteTransactions } from "../application/remote-transactions";
import { startSync, syncStatus } from "../application/sync";
import {
	BindingDTO,
	CardCalendarReturn,
	ConfigurationReturn,
	CreateConnectionDTO,
	CreateConnectionReturn,
	InstitutionsReturn,
	ReauthorizeConnectionDTO,
	RemoteTransactionsReturn,
	SuccessReturn,
	SupportedCountriesReturn,
	SyncStartReturn,
	SyncStatusReturn,
} from "./BankSyncDTO";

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
	.post(
		"/connections/:id/reauthorize",
		async ({ request, params, body }) =>
			reauthorizeConnection(await requireUserId(request), params.id, body),
		{
			body: ReauthorizeConnectionDTO,
			detail: { operationId: "postBankSyncConnectionsByIdReauthorize" },
			response: CreateConnectionReturn,
		},
	)
	.get(
		"/connections/:id/accounts/:accountId/transactions",
		async ({ request, params }) =>
			previewRemoteTransactions(await requireUserId(request), params.id, params.accountId),
		{
			detail: { operationId: "getBankSyncConnectionsByIdAccountsByAccountIdTransactions" },
			response: RemoteTransactionsReturn,
		},
	)
	.get(
		"/connections/:id/accounts/:accountId/card-calendar",
		async ({ request, params }) =>
			previewCardCalendar(await requireUserId(request), params.id, params.accountId),
		{
			detail: { operationId: "getBankSyncConnectionsByIdAccountsByAccountIdCardCalendar" },
			response: CardCalendarReturn,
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
	.post(
		"/sync",
		async ({ request, body }) => startSync(await requireUserId(request), body.force, body.full),
		{
			body: t.Object({ force: t.Optional(t.Boolean()), full: t.Optional(t.Boolean()) }),
			detail: { operationId: "postBankSyncSync" },
			response: SyncStartReturn,
		},
	)
	.get("/sync", async ({ request, query }) => syncStatus(await requireUserId(request), query.runId), {
		detail: { operationId: "getBankSyncSync" },
		query: t.Object({ runId: t.Optional(t.String({ maxLength: 36 })) }),
		response: SyncStatusReturn,
	});
