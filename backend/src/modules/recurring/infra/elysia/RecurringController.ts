import Elysia, { t } from "elysia";
import { requireUserId } from "~/modules/auth";
import { requireEditableOwner, resolveCreateOwner } from "~/modules/auth/ownership";
import { requireViewContext } from "~/modules/auth/view-context";
import { viewCacheParameters } from "~/modules/sharing/application/shared-scope";
import { distributedCache } from "~/shared/infra/cache";
import { strictJsonBody } from "~/shared/infra/elysia/strict-json-body";
import { associateRecurrence, disassociateRecurrence } from "../../application/associate-recurrence";
import { getCachedRecurrenceHistory } from "../../application/recurrence-history";
import {
	deleteRecurrence,
	getViewRecurrence,
	listViewRecurrenceSummaries,
	materializeRecurrence,
	saveRecurrence,
} from "../../application/recurrences";
import {
	AdvanceRecurrenceBody,
	AdvanceRecurrenceReturn,
	AssociateRecurrenceBody,
	DisassociateRecurrenceBody,
	RecurrenceCreateBody,
	RecurrenceHistoryQuery,
	RecurrenceHistoryReturn,
	RecurrenceReturn,
	RecurrenceSuccessReturn,
	RecurrenceSummaryViewReturn,
	RecurrenceViewReturn,
	ReplayRecurrenceBody,
	ReplayRecurrenceReturn,
	UpdateRecurrenceBody,
} from "./RecurrenceDTO";

const editableOwner = async (request: Request, id: string) =>
	requireEditableOwner("Recurrence", id, await requireUserId(request));
const params = t.Object({ id: t.String({ maxLength: 36, minLength: 1 }) });
export const RecurringController = new Elysia({ prefix: "/recurring" })
	.onTransform(({ request, body }) => {
		const path = new URL(request.url).pathname;
		if (request.method === "POST" && /^\/recurring\/?$/.test(path))
			strictJsonBody(body, RecurrenceCreateBody);
		if (request.method === "PATCH" && /^\/recurring\/[^/]+\/?$/.test(path))
			strictJsonBody(body, UpdateRecurrenceBody);
	})
	.get(
		"/",
		async ({ request, query, set }) => {
			const view = await requireViewContext(request);
			const cached = await distributedCache.remember(
				view.actorId,
				"schedules:overview",
				viewCacheParameters(view, { isActive: query.isActive, version: 3 }),
				() => listViewRecurrenceSummaries(view, query.isActive),
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return undefined as never;
			}
			return cached.value;
		},
		{
			detail: { operationId: "getRecurring" },
			query: t.Object({ isActive: t.Optional(t.Boolean()) }),
			response: t.Array(RecurrenceSummaryViewReturn),
		},
	)
	.get(
		"/:id",
		async ({ request, params, set }) => {
			const view = await requireViewContext(request);
			const cached = await distributedCache.remember(
				view.actorId,
				"schedules:detail",
				viewCacheParameters(view, { id: params.id, version: 3 }),
				() => getViewRecurrence(view, params.id),
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return undefined as never;
			}
			return cached.value;
		},
		{ detail: { operationId: "getRecurringById" }, params, response: RecurrenceViewReturn },
	)
	.post(
		"/",
		async ({ request, body }) => {
			const { ownerId: requestedOwnerId, ...input } = body;
			const ownerId = await resolveCreateOwner(await requireUserId(request), {
				accountIds: [input.originFinancialAccountId, input.destinationFinancialAccountId],
				creditCardId: input.creditCardId,
				ownerId: requestedOwnerId,
			});
			return saveRecurrence(ownerId, input);
		},
		{
			body: RecurrenceCreateBody,
			detail: { operationId: "postRecurring" },
			response: RecurrenceReturn,
		},
	)
	.patch(
		"/:id",
		async ({ request, params, body }) =>
			saveRecurrence(await editableOwner(request, params.id), body, params.id),
		{
			body: UpdateRecurrenceBody,
			detail: { operationId: "patchRecurringById" },
			params,
			response: RecurrenceReturn,
		},
	)
	.delete(
		"/:id",
		async ({ request, params, query }) =>
			deleteRecurrence(await editableOwner(request, params.id), params.id, query.deleteTransactions),
		{
			detail: { operationId: "deleteRecurringById" },
			params,
			query: t.Object({ deleteTransactions: t.Optional(t.Boolean()) }),
			response: RecurrenceSuccessReturn,
		},
	)
	.get(
		"/:id/history",
		async ({ request, params, query, set }) => {
			const view = await requireViewContext(request);
			const cached = await getCachedRecurrenceHistory(
				view.actorId,
				params.id,
				query,
				undefined,
				undefined,
				view,
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return undefined as never;
			}
			return cached.value;
		},
		{
			detail: { operationId: "getRecurringByIdHistory" },
			params,
			query: RecurrenceHistoryQuery,
			response: RecurrenceHistoryReturn,
		},
	)
	.post(
		"/:id/associate",
		async ({ request, params, body }) =>
			associateRecurrence(await editableOwner(request, params.id), params.id, body),
		{
			body: AssociateRecurrenceBody,
			params,
			response: RecurrenceSuccessReturn,
		},
	)
	.post(
		"/:id/disassociate",
		async ({ request, params, body }) =>
			disassociateRecurrence(await editableOwner(request, params.id), params.id, body),
		{
			body: DisassociateRecurrenceBody,
			params,
			response: RecurrenceSuccessReturn,
		},
	)
	.post(
		"/:id/advance",
		async ({ request, params, body }) => ({
			created: await materializeRecurrence(
				await editableOwner(request, params.id),
				params.id,
				undefined,
				undefined,
				body,
			),
		}),
		{
			body: AdvanceRecurrenceBody,
			detail: { operationId: "postRecurringByIdAdvance" },
			params,
			response: AdvanceRecurrenceReturn,
		},
	)
	.post(
		"/:id/replay",
		async ({ request, params, body }) => ({
			created: await materializeRecurrence(
				await editableOwner(request, params.id),
				params.id,
				body.through,
				body,
			),
		}),
		{
			body: ReplayRecurrenceBody,
			detail: { operationId: "postRecurringByIdReplay" },
			params,
			response: ReplayRecurrenceReturn,
		},
	);
