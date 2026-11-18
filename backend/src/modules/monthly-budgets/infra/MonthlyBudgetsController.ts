import { businessNow } from "@zaimu/finance/time-zone";
import { startOfDay } from "date-fns";
import Elysia, { t } from "elysia";
import { requireUserId } from "~/modules/auth";
import { requireEditableOwner, resolveCreateOwner } from "~/modules/auth/ownership";
import { requireViewContext } from "~/modules/auth/view-context";
import { defaultCurrency } from "~/modules/currencies/application/currency-defaults";
import { dateKey } from "~/modules/dashboard/application";
import { distributedCache } from "~/shared/infra/cache";
import { getMonthlyBudgetSummary } from "../application/monthly-budget-summary";
import {
	deleteMonthlyBudget,
	listViewMonthlyBudgets,
	saveMonthlyBudget,
} from "../application/monthly-budgets";
import {
	MonthlyBudgetBody,
	MonthlyBudgetCreateBody,
	MonthlyBudgetReturn,
	MonthlyBudgetSummaryQuery,
	MonthlyBudgetSummaryReturn,
	MonthlyBudgetViewReturn,
} from "./MonthlyBudgetsDTO";

const params = t.Object({ id: t.String({ maxLength: 36, minLength: 1 }) });
export const MonthlyBudgetsController = new Elysia({ prefix: "/monthly-budgets" })
	.get("/", async ({ request }) => listViewMonthlyBudgets(await requireViewContext(request)), {
		detail: { operationId: "getMonthlyBudgets", tags: ["MonthlyBudgets"] },
		response: t.Array(MonthlyBudgetViewReturn),
	})
	.get(
		"/summary",
		async ({ request, query, set }) => {
			const userId = await requireUserId(request);
			const locationCurrency = request.headers.get("X-Currency");
			// The summary reads exactly what the dashboard loader reads, so it shares the "dashboard" namespace and
			// every event that invalidates the dashboard also retires it. The business day is part of the key
			// because the summary splits known and projected amounts at today.
			const cached = await distributedCache.remember(
				userId,
				"dashboard",
				{
					day: dateKey(startOfDay(businessNow())),
					locationCurrency,
					month: query.month,
					resource: "monthly-budget-summary",
				},
				async () =>
					getMonthlyBudgetSummary(
						userId,
						query.month,
						await defaultCurrency(userId, locationCurrency),
					),
			);
			set.headers.etag = cached.etag;
			set.headers["x-cache"] = cached.hit ? "HIT" : "MISS";
			if (request.headers.get("if-none-match") === cached.etag) {
				set.status = 304;
				return null;
			}
			return cached.value;
		},
		{
			detail: { operationId: "getMonthlyBudgetsSummary", tags: ["MonthlyBudgets"] },
			query: MonthlyBudgetSummaryQuery,
			response: { 200: MonthlyBudgetSummaryReturn, 304: t.Null() },
		},
	)
	.post(
		"/",
		async ({ request, body }) => {
			const actor = await requireUserId(request);
			return saveMonthlyBudget(await resolveCreateOwner(actor, { ownerId: body.ownerId }), body);
		},
		{
			body: MonthlyBudgetCreateBody,
			detail: { operationId: "postMonthlyBudgets", tags: ["MonthlyBudgets"] },
			response: MonthlyBudgetReturn,
		},
	)
	.put(
		"/:id",
		async ({ request, body, params }) => {
			const ownerId = await requireEditableOwner(
				"MonthlyBudget",
				params.id,
				await requireUserId(request),
			);
			return saveMonthlyBudget(ownerId, body, params.id);
		},
		{
			body: MonthlyBudgetBody,
			detail: { operationId: "putMonthlyBudgetsById", tags: ["MonthlyBudgets"] },
			params,
			response: MonthlyBudgetReturn,
		},
	)
	.delete(
		"/:id",
		async ({ request, params }) => {
			const ownerId = await requireEditableOwner(
				"MonthlyBudget",
				params.id,
				await requireUserId(request),
			);
			return deleteMonthlyBudget(ownerId, params.id);
		},
		{
			detail: { operationId: "deleteMonthlyBudgetsById", tags: ["MonthlyBudgets"] },
			params,
			response: t.Object({ success: t.Boolean() }),
		},
	);
