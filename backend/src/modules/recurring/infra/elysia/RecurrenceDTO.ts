import { t } from "elysia";
import { DebtSplitInputDTO, DebtSplitReturnDTO } from "~/modules/debts/infra/elysia/DebtSplitsDTO";
import { DataAccess } from "~/modules/sharing/infra/DataSharesDTO";
import { TagList } from "~/modules/tags/infra/elysia/TagsDTO";

const Id = t.String({ maxLength: 36, minLength: 1 });
const NullableId = t.Nullable(Id);
const DateString = t.String({ format: "date" });
export const RecurrenceBody = t.Object(
	{
		amount: t.Number({ exclusiveMinimum: 0, maximum: 9999999999.99 }),
		creditCardId: t.Optional(NullableId),
		currency: t.Optional(t.String({ pattern: "^[A-Z]{3}$" })),
		dayOfMonth: t.Optional(t.Nullable(t.Integer({ maximum: 31, minimum: 1 }))),
		dayOfWeek: t.Optional(t.Nullable(t.Integer({ maximum: 6, minimum: 0 }))),
		debtSplit: t.Optional(t.Nullable(DebtSplitInputDTO)),
		destinationFinancialAccountId: t.Optional(NullableId),
		endDate: t.Optional(t.Nullable(DateString)),
		installments: t.Optional(t.Integer({ maximum: 48, minimum: 1 })),
		interval: t.Integer({ maximum: 10000, minimum: 1 }),
		isActive: t.Optional(t.Boolean()),
		movement: t.Union([
			t.Literal("INCOME"),
			t.Literal("EXPENSE"),
			t.Literal("TRANSFER"),
			t.Literal("CARD_PURCHASE"),
			t.Literal("CARD_PAYMENT"),
		]),
		name: t.String({ maxLength: 100, minLength: 1 }),
		originFinancialAccountId: t.Optional(NullableId),
		startDate: DateString,
		storeName: t.Optional(t.Nullable(t.String({ maxLength: 200 }))),
		tags: t.Optional(TagList),
		unit: t.Union([t.Literal("DAY"), t.Literal("WEEK"), t.Literal("MONTH"), t.Literal("YEAR")]),
	},
	{ additionalProperties: false },
);
export type RecurrenceBody = typeof RecurrenceBody.static;
/** Create body: an editor of a share may create the recurrence for the owner. */
export const RecurrenceCreateBody = t.Object(
	{ ...RecurrenceBody.properties, ownerId: t.Optional(t.String({ maxLength: 36 })) },
	{ additionalProperties: false },
);
export const UpdateRecurrenceBody = t.Partial(RecurrenceBody);
export type UpdateRecurrenceBody = typeof UpdateRecurrenceBody.static;
// Presentation includes computed debt split plus tag metadata supplied by existing domain helpers.
export const RecurrenceReturn = t.Object({
	...RecurrenceBody.properties,
	createdAt: t.String(),
	currency: t.String(),
	debtSplit: t.Nullable(DebtSplitReturnDTO),
	id: Id,
	isActive: t.Boolean(),
	materializedThrough: DateString,
	needsConfiguration: t.Boolean(),
	tags: TagList,
	updatedAt: t.String(),
	userId: Id,
});
export const RecurrenceSummaryReturn = t.Omit(RecurrenceReturn, ["debtSplit"]);
/** Read shapes: sync keeps the base returns; reads add the owner and the viewer's access. */
/** Absent on mutation responses and local data, which always belong to the signed-in user. */
const viewFields = { access: t.Optional(DataAccess), ownerId: t.Optional(t.String()) };
export const RecurrenceViewReturn = t.Object({ ...RecurrenceReturn.properties, ...viewFields });
export const RecurrenceSummaryViewReturn = t.Object({ ...RecurrenceSummaryReturn.properties, ...viewFields });
export const RecurrenceHistoryItem = t.Object({
	changedAt: t.String(),
	field: t.String(),
	id: Id,
	newValue: t.Nullable(t.String()),
	oldValue: t.Nullable(t.String()),
	recurrenceId: Id,
});
export const RecurrenceHistoryQuery = t.Object({
	cursor: t.Optional(t.String()),
	limit: t.Optional(t.Integer({ maximum: 100, minimum: 1 })),
});
export const RecurrenceHistoryReturn = t.Object({
	hasMore: t.Boolean(),
	items: t.Array(RecurrenceHistoryItem),
	nextCursor: t.Nullable(t.String()),
});
export const RecurrenceSuccessReturn = t.Object({ success: t.Literal(true) });
export const ReplayRecurrenceBody = t.Object({ from: DateString, through: DateString });
export const ReplayRecurrenceReturn = t.Object({ created: t.Integer({ minimum: 0 }) });

export const AdvanceRecurrenceBody = t.Object(
	{ time: t.Optional(t.Nullable(t.String({ pattern: "^(?:[01]\\d|2[0-3]):[0-5]\\d$" }))) },
	{ additionalProperties: false },
);
export type AdvanceRecurrenceBody = typeof AdvanceRecurrenceBody.static;
export const AdvanceRecurrenceReturn = t.Object({ created: t.Integer({ minimum: 0 }) });

export const AssociateRecurrenceBody = t.Object({
	/** Period a payment covers when coarser than the schedule unit: settles every occurrence scheduled in it. */
	coverUnit: t.Optional(t.Union([t.Literal("WEEK"), t.Literal("MONTH"), t.Literal("YEAR")])),
	date: t.String({ format: "date" }),
	kind: t.Union([t.Literal("TRANSACTION"), t.Literal("PURCHASE")]),
	recordId: t.String({ maxLength: 36, minLength: 1 }),
});
export type AssociateRecurrenceBody = typeof AssociateRecurrenceBody.static;

export const DisassociateRecurrenceBody = t.Object({
	kind: t.Union([t.Literal("TRANSACTION"), t.Literal("PURCHASE")]),
	recordId: t.String({ maxLength: 36, minLength: 1 }),
});
export type DisassociateRecurrenceBody = typeof DisassociateRecurrenceBody.static;

export const ImportRecurrenceDTO = t.Object({
	date: t.String({ format: "date" }),
	recurrenceId: t.String({ maxLength: 36, minLength: 1 }),
});
export type ImportRecurrenceDTO = typeof ImportRecurrenceDTO.static;
export const ApproveImportItemBody = t.Optional(t.Object({ recurrence: t.Optional(ImportRecurrenceDTO) }));
