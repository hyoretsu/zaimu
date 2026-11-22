import { t } from "elysia";
import { DataAccess } from "~/modules/sharing/infra/DataSharesDTO";
import { TagText } from "~/modules/tags/infra/elysia/TagsDTO";

const Month = t.String({ pattern: "^[0-9]{4}-(0[1-9]|1[0-2])$" });
export const MonthlyBudgetBody = t.Object({
	amount: t.Optional(t.Nullable(t.Number({ maximum: 99999999999999, minimum: 0 }))),
	currency: t.String({ pattern: "^[A-Z]{3}$" }),
	endMonth: t.Optional(t.Nullable(Month)),
	name: t.String({ maxLength: 100 }),
	parentBudgetId: t.Optional(t.Nullable(t.String({ maxLength: 36, minLength: 1 }))),
	source: t.Union([
		t.Literal("TAG"),
		t.Literal("STATEMENTS"),
		t.Literal("CUSTOM"),
		t.Literal("RESERVE"),
		t.Literal("UNCATEGORIZED"),
	]),
	startMonth: Month,
	tag: t.Optional(t.Nullable(TagText)),
});
export type MonthlyBudgetBody = typeof MonthlyBudgetBody.static;
/** Create body: an editor of a share may create the budget for the owner. */
export const MonthlyBudgetCreateBody = t.Object({
	...MonthlyBudgetBody.properties,
	ownerId: t.Optional(t.String({ maxLength: 36 })),
});
export const MonthlyBudgetReturn = t.Object({
	...MonthlyBudgetBody.properties,
	amount: t.Number({ maximum: 99999999999999, minimum: 0 }),
	createdAt: t.String({ format: "date-time" }),
	deletedAt: t.Nullable(t.String({ format: "date-time" })),
	endMonth: t.Nullable(Month),
	id: t.String({ maxLength: 36, minLength: 1 }),
	tag: t.Nullable(TagText),
	updatedAt: t.String({ format: "date-time" }),
	userId: t.String(),
});
export type MonthlyBudgetReturn = typeof MonthlyBudgetReturn.static;
/** Read shape: the sync contract keeps `MonthlyBudgetReturn`; reads add the owner and the viewer's access. */
export const MonthlyBudgetViewReturn = t.Object({
	...MonthlyBudgetReturn.properties,
	access: t.Optional(DataAccess),
	ownerId: t.Optional(t.String()),
});
export type MonthlyBudgetViewReturn = typeof MonthlyBudgetViewReturn.static;
export const SyncMonthlyBudget = t.Object({
	...MonthlyBudgetReturn.properties,
	baseUpdatedAt: t.Optional(t.String({ format: "date-time" })),
});

export const MonthlyBudgetSummaryQuery = t.Object({ month: Month });
export const MonthlyBudgetSummaryReturn = t.Object({
	items: t.Array(
		t.Object({
			...MonthlyBudgetBody.properties,
			additionalAmount: t.Number(),
			amount: t.Number({ maximum: 99999999999999, minimum: 0 }),
			endMonth: t.Nullable(Month),
			id: t.String({ maxLength: 36, minLength: 1 }),
			knownAmount: t.Number(),
			plannedAmount: t.Number(),
			projectedAmount: t.Number(),
			tag: t.Nullable(TagText),
		}),
	),
	month: Month,
});
