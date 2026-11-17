import { t } from "elysia";
import { DataAccess } from "~/modules/sharing/infra/DataSharesDTO";

export const CategorySummaryReturn = t.Object({
	access: DataAccess,
	color: t.Union([t.String(), t.Null()]),
	icon: t.Union([t.String(), t.Null()]),
	id: t.String(),
	name: t.String(),
	ownerId: t.String(),
	parentId: t.Union([t.String(), t.Null()]),
	userId: t.String(),
});
export const CategoryPageReturn = t.Object({
	hasMore: t.Boolean(),
	items: t.Array(CategorySummaryReturn),
	nextCursor: t.Union([t.String(), t.Null()]),
});
