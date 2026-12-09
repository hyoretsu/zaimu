import { t } from "elysia";

export const EntryKind = t.Union([
	t.Literal("EXPENSE"),
	t.Literal("INCOME"),
	t.Literal("TRANSFER"),
	t.Literal("CARD_PURCHASE"),
	t.Literal("RECURRENCE"),
]);

export const EntryDebtSplitMethod = t.Union([
	t.Literal("SHARES"),
	t.Literal("PERCENTAGES"),
	t.Literal("FIXED_AMOUNTS"),
]);

export const EntryRecurrenceUnit = t.Union([
	t.Literal("DAY"),
	t.Literal("WEEK"),
	t.Literal("MONTH"),
	t.Literal("YEAR"),
]);

export const ParseEntryDTO = t.Object({
	image: t.Optional(t.String({ maxLength: 10_000_000, minLength: 1 })),
	text: t.String({ maxLength: 2000, minLength: 1 }),
	timezone: t.String({ maxLength: 64, minLength: 1 }),
	today: t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
});
export type ParseEntryDTO = typeof ParseEntryDTO.static;

const EntryCandidate = t.Object({ id: t.String(), name: t.String() });

/** A name written by the user plus what the server could resolve it to among the user's own records. */
export const EntryTargetReturn = t.Object({
	candidates: t.Array(EntryCandidate),
	/** Credit card record id; only set for resolved cards. */
	creditCardId: t.Nullable(t.String()),
	/** Resolved record id; null when unresolved or ambiguous (then see `candidates`). */
	id: t.Nullable(t.String()),
	name: t.Nullable(t.String()),
	status: t.Union([t.Literal("RESOLVED"), t.Literal("AMBIGUOUS"), t.Literal("UNRESOLVED")]),
	text: t.String(),
});
export type EntryTargetReturn = typeof EntryTargetReturn.static;

export const ParseEntryReturn = t.Object({
	account: t.Nullable(EntryTargetReturn),
	amount: t.String(),
	card: t.Nullable(EntryTargetReturn),
	currency: t.Nullable(t.String()),
	date: t.String(),
	debtSplit: t.Nullable(
		t.Object({
			method: EntryDebtSplitMethod,
			ownerIncluded: t.Nullable(t.Boolean()),
			participants: t.Array(
				t.Object({
					/** Decimal string; only for FIXED_AMOUNTS. */
					amount: t.Nullable(t.String()),
					/** Only for PERCENTAGES. */
					percentage: t.Nullable(t.Number()),
					person: EntryTargetReturn,
					/** Only for SHARES. */
					shares: t.Nullable(t.Number()),
				}),
			),
		}),
	),
	description: t.String(),
	destinationAccount: t.Nullable(EntryTargetReturn),
	installments: t.Nullable(t.Integer()),
	kind: EntryKind,
	recurrence: t.Nullable(t.Object({ interval: t.Integer(), unit: EntryRecurrenceUnit })),
	tags: t.Array(t.String()),
});
export type ParseEntryReturn = typeof ParseEntryReturn.static;
