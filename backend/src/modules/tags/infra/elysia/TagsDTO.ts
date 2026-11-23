import { t } from "elysia";

/** A tag is its own text. Writes send `tags`; reads return the same list. */
export const TagText = t.String({ maxLength: 50, minLength: 1 });
export const TagList = t.Array(TagText, { maxItems: 20 });

export const TagSummaryReturn = t.Object({ name: t.String() });
export const TagPageReturn = t.Object({
	hasMore: t.Boolean(),
	items: t.Array(TagSummaryReturn),
	nextCursor: t.Union([t.String(), t.Null()]),
});
