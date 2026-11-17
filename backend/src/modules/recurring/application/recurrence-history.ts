import type { ViewContext } from "~/modules/auth/view-context";
import { recurrenceScopeSql, viewCacheParameters } from "~/modules/sharing/application/shared-scope";
import {
	decodePaginationCursor,
	encodePaginationCursor,
	paginationFilterHash,
} from "~/shared/application/pagination-cursor";
import { HttpException } from "~/shared/errors";
import { distributedCache } from "~/shared/infra/cache";
import { queryRaw } from "~/shared/infra/sql";
import { getStoredRecurrence } from "./recurrences";

async function assertVisibleRecurrence(view: ViewContext, id: string) {
	const params = { actor: "$1", owners: "$3" };
	const [row] = await queryRaw(
		`SELECT recurrence."id" FROM "Recurrence" recurrence WHERE recurrence."id"=$2 AND ${recurrenceScopeSql(view, "recurrence", params)}`,
		[view.actorId, id, view.ownerIds],
	);
	if (!row) throw new HttpException("Recorrência não encontrada", 404);
}

export async function getCachedRecurrenceHistory(
	userId: string,
	id: string,
	options: { cursor?: string; limit?: number },
	source?: string,
	resolveId?: () => Promise<string>,
	view?: ViewContext,
) {
	const limit = options.limit ?? 50;
	const filterHash = paginationFilterHash(view?.key ? `${userId}:${view.key}` : userId, {
		domain: "recurrence-history",
		id,
		source,
	});
	const cacheParameters = { cursor: options.cursor, id, limit, source };
	const cursor = decodePaginationCursor(
		options.cursor,
		filterHash,
		(value): value is { changedAt: string; id: string } => {
			if (!value || typeof value !== "object") return false;
			const item = value as Record<string, unknown>;
			return (
				typeof item.id === "string" &&
				item.id.length > 0 &&
				typeof item.changedAt === "string" &&
				Number.isFinite(Date.parse(item.changedAt))
			);
		},
	);
	return distributedCache.remember(
		userId,
		"schedules:history",
		view ? viewCacheParameters(view, cacheParameters) : cacheParameters,
		async () => {
			const recurrenceId = resolveId ? await resolveId() : id;
			if (view) await assertVisibleRecurrence(view, recurrenceId);
			else await getStoredRecurrence(userId, recurrenceId);
			const rows = await queryRaw<{
				id: string;
				recurrenceId: string;
				field: string;
				oldValue: string | null;
				newValue: string | null;
				changedAt: Date;
			}>(
				`SELECT "id", "recurrenceId", "field", "oldValue", "newValue", "changedAt" FROM "RecurrenceHistory"
 WHERE "recurrenceId"=$1 AND ($2::timestamp IS NULL OR ("changedAt", "id") < ($2::timestamp, $3::text))
 ORDER BY "changedAt" DESC,"id" DESC LIMIT $4`,
				[recurrenceId, cursor?.changedAt ?? null, cursor?.id ?? null, limit + 1],
			);
			const hasMore = rows.length > limit,
				items = rows.slice(0, limit).map(row => ({ ...row, changedAt: row.changedAt.toISOString() })),
				last = items.at(-1);
			return {
				hasMore,
				items,
				nextCursor:
					hasMore && last
						? encodePaginationCursor({
								filterHash,
								value: { changedAt: last.changedAt, id: last.id },
							})
						: null,
			};
		},
	);
}
