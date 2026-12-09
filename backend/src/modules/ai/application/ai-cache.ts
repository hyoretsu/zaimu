import { executeRaw, queryRaw } from "~/shared/infra/sql";
import type { AiTask } from "../domain/ai-tasks";

/** Normalized cache key: lower-cased, collapsed whitespace, bounded. Never the full original transaction. */
export const normalizeCacheKey = (text: string) =>
	text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 200);

export const getCachedSuggestion = async <T>(
	userId: string,
	task: AiTask,
	key: string,
): Promise<T | undefined> => {
	const rows = await queryRaw<{ result: T }>(
		`SELECT "result" FROM "AiSuggestionCache" WHERE "userId"=$1 AND "task"=$2 AND "key"=$3`,
		[userId, task, normalizeCacheKey(key)],
	);
	return rows[0]?.result;
};

export const setCachedSuggestion = async (userId: string, task: AiTask, key: string, result: unknown) => {
	await executeRaw(
		`INSERT INTO "AiSuggestionCache" ("id","userId","task","key","result") VALUES ($1,$2,$3,$4,$5::jsonb) ON CONFLICT ("userId","task","key") DO UPDATE SET "result"=EXCLUDED."result","createdAt"=now()`,
		[crypto.randomUUID(), userId, task, normalizeCacheKey(key), JSON.stringify(result)],
	);
};
