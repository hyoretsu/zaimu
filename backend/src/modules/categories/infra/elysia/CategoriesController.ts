import Elysia, { t } from "elysia";
import { assertDirectOwnership, requireUserId } from "~/modules/auth";
import { ownView, requireViewContext, type ViewContext } from "~/modules/auth/view-context";
import {
	accessSql,
	scopeValues,
	tagScopeSql,
	viewCacheParameters,
} from "~/modules/sharing/application/shared-scope";
import { catalogFilterHash, catalogPage, decodeCatalogCursor } from "~/shared/application/catalog-pagination";
import { HttpException } from "~/shared/errors";
import { distributedCache } from "~/shared/infra/cache";
import { db, executeStatement, queryFirst, queryRaw } from "~/shared/infra/sql";
import { categoryLookupIds } from "../../application/category-lookup";
import { CategoryPageReturn, CategorySummaryReturn } from "./CategoriesDTO";

// The catalog only feeds pickers: the unused parentId is not selected.
interface CategoryRow {
	access: "OWNER" | "EDIT" | "VIEW";
	color: string | null;
	icon: string | null;
	id: string;
	name: string;
	ownerId: string;
	userId: string;
}

const categoryScope = (view: ViewContext) => tagScopeSql(view, "category", { actor: "$1", owners: "$2" });
const categoryAccess = accessSql("category", "Category", { actor: "$1" });

/**
 * Category catalog page rows visible to the view (own tags plus tags shared by accepted owners).
 * Order and cursor are byte-wise ("C") on (name, id).
 */
export const listCategoryRows = (
	userId: string,
	search: string,
	cursor: { id: string; name: string } | undefined,
	rowLimit: number,
	view: ViewContext = ownView(userId),
) =>
	queryRaw<CategoryRow & Record<string, unknown>>(
		`SELECT category."id",category."name",category."userId",category."userId" AS "ownerId",${categoryAccess} AS "access",category."color",category."icon"
 FROM "Category" category
 WHERE ${categoryScope(view)}
 AND strpos(public.normalize_search(category."name"), public.normalize_search($3::text)) > 0
 AND ($4::text IS NULL OR (category."name" COLLATE "C", category."id" COLLATE "C") > ($4::text COLLATE "C", $5::text COLLATE "C"))
 ORDER BY category."name" COLLATE "C" ASC, category."id" COLLATE "C" ASC LIMIT $6`,
		[...scopeValues(view), search, cursor?.name ?? null, cursor?.id ?? null, rowLimit],
	);

export const CategoriesController = new Elysia({ prefix: "/categories" })
	.get(
		"/",
		async ({ request, query, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const search = (query.search ?? "").trim();
			const limit = query.limit ?? 50;
			const hash = catalogFilterHash(
				userId,
				"categories",
				view.includeShared ? `${view.key}|${search}` : search,
			);
			const cursor = decodeCatalogCursor(query.cursor, hash);
			const cached = await distributedCache.remember(
				userId,
				"categories:list",
				viewCacheParameters(view, { cursor: query.cursor, limit, search, version: 3 }),
				async () => {
					const rows = await listCategoryRows(userId, search, cursor ?? undefined, limit + 1, view);
					return catalogPage(rows, limit, hash);
				},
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
			detail: { operationId: "getCategories", tags: ["Categories"] },
			query: t.Object({
				cursor: t.Optional(t.String()),
				limit: t.Optional(t.Integer({ maximum: 100, minimum: 1 })),
				search: t.Optional(t.String({ maxLength: 200 })),
			}),
			response: CategoryPageReturn,
		},
	)
	.get(
		"/lookup",
		async ({ request, query, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const ids = categoryLookupIds(query.ids);
			const cached = await distributedCache.remember(
				userId,
				"categories:detail",
				viewCacheParameters(view, { ids, version: 2 }),
				async () => {
					if (!ids.length) return [];
					return queryRaw<CategoryRow & Record<string, unknown>>(
						`SELECT category."id",category."name",category."userId",category."userId" AS "ownerId",${categoryAccess} AS "access",category."color",category."icon"
 FROM "Category" category WHERE ${categoryScope(view)} AND category."id"=ANY($3::varchar[])
 ORDER BY category."name" COLLATE "C" ASC, category."id" COLLATE "C" ASC`,
						[...scopeValues(view), ids],
					);
				},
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
			detail: { operationId: "getCategoriesLookup", tags: ["Categories"] },
			query: t.Object({ ids: t.String({ maxLength: 40000 }) }),
			response: t.Array(CategorySummaryReturn),
		},
	)
	.get(
		"/:id",
		async ({ params, request, set }) => {
			const view = await requireViewContext(request);
			const userId = view.actorId;
			const cached = await distributedCache.remember(
				userId,
				"categories:detail",
				viewCacheParameters(view, { id: params.id }),
				async () => {
					const [category] = await queryRaw<
						CategoryRow & { createdAt: Date; parentId: string | null; updatedAt: Date } & Record<
								string,
								unknown
							>
					>(
						`SELECT category."id",category."userId",category."userId" AS "ownerId",${categoryAccess} AS "access",category."name",category."color",category."icon",category."parentId",category."createdAt",category."updatedAt"
 FROM "Category" category WHERE category."id"=$3 AND ${categoryScope(view)}`,
						[...scopeValues(view), params.id],
					);

					if (!category) {
						throw new HttpException("Category not found", 404);
					}

					return category;
				},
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
			detail: { operationId: "getCategoriesById", tags: ["Categories"] },
			params: t.Object({
				id: t.String({ maxLength: 36, minLength: 1 }),
			}),
		},
	)
	.post(
		"/",
		async ({ body, request }) => {
			const userId = await requireUserId(request);
			const existing = await queryFirst(
				db.sql.public.Category.select("id")
					.where((fields, functions) =>
						functions.and(
							functions.eq(fields.userId, userId),
							functions.eq(fields.name, body.name),
						),
					)
					.limit(1)
					.build(),
			);

			if (existing) {
				throw new HttpException("Category with this name already exists", 409);
			}

			const category = await queryFirst(
				db.sql.public.Category.insert([
					{
						color: body.color,
						icon: body.icon,
						name: body.name,
						parentId: body.parentId,
						userId,
					},
				])
					.returning("id", "userId", "name", "color", "icon", "parentId", "createdAt", "updatedAt")
					.build(),
			);
			if (!category) throw new HttpException("Category not created", 500);

			return category;
		},
		{
			body: t.Object({
				color: t.Optional(t.String({ maxLength: 7 })),
				icon: t.Optional(t.String({ maxLength: 50 })),
				name: t.String({ maxLength: 50 }),
				parentId: t.Optional(t.String({ maxLength: 36, minLength: 1 })),
			}),
			detail: { operationId: "postCategories", tags: ["Categories"] },
		},
	)
	.patch(
		"/:id",
		async ({ params, body, request }) => {
			const userId = await requireUserId(request);
			await assertDirectOwnership("Category", params.id, userId);
			const existing = await queryFirst(
				db.sql.public.Category.select("id")
					.where((fields, functions) => functions.eq(fields.id, params.id))
					.limit(1)
					.build(),
			);

			if (!existing) {
				throw new HttpException("Category not found", 404);
			}

			const category = await queryFirst(
				db.sql.public.Category.update({
					...(body.name && { name: body.name }),
					...(body.color !== undefined && { color: body.color }),
					...(body.icon !== undefined && { icon: body.icon }),
					...(body.parentId !== undefined && { parentId: body.parentId }),
					updatedAt: new Date(),
				} as never)
					.where((fields, functions) => functions.eq(fields.id, params.id))
					.returning("id", "userId", "name", "color", "icon", "parentId", "createdAt", "updatedAt")
					.build(),
			);
			if (!category) throw new HttpException("Category not found", 404);

			return category;
		},
		{
			body: t.Object({
				color: t.Optional(t.Nullable(t.String({ maxLength: 7 }))),
				icon: t.Optional(t.Nullable(t.String({ maxLength: 50 }))),
				name: t.Optional(t.String({ maxLength: 50 })),
				parentId: t.Optional(t.Nullable(t.String({ maxLength: 36, minLength: 1 }))),
			}),
			detail: { operationId: "patchCategoriesById", tags: ["Categories"] },
			params: t.Object({
				id: t.String({ maxLength: 36, minLength: 1 }),
			}),
		},
	)
	.delete(
		"/:id",
		async ({ params, request }) => {
			const userId = await requireUserId(request);
			await assertDirectOwnership("Category", params.id, userId);
			const existing = await queryFirst(
				db.sql.public.Category.select("id")
					.where((fields, functions) => functions.eq(fields.id, params.id))
					.limit(1)
					.build(),
			);

			if (!existing) {
				throw new HttpException("Category not found", 404);
			}

			await executeStatement(
				db.sql.public.Category.delete()
					.where((fields, functions) => functions.eq(fields.id, params.id))
					.build(),
			);
			return { success: true };
		},
		{
			detail: { operationId: "deleteCategoriesById", tags: ["Categories"] },
			params: t.Object({
				id: t.String({ maxLength: 36, minLength: 1 }),
			}),
		},
	);
