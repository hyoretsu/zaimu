import { executeRaw, queryRaw } from "~/shared/infra/sql";
import type { AiTask } from "../domain/ai-tasks";

export type AiUsageStatus = "ERROR" | "INVALID_OUTPUT" | "OK" | "TIMEOUT";

export interface AiUsageRecord {
	inputTokens: number;
	latencyMs: number;
	model: string;
	outputTokens: number;
	provider: string;
	status: AiUsageStatus;
	task: AiTask;
	userId: string;
}

export interface AiUsageStore {
	/** Requests the user made today (UTC) for the task. */
	countToday(userId: string, task: AiTask): Promise<number>;
	/** Stores metadata only: never prompts, inputs or outputs. */
	record(usage: AiUsageRecord): Promise<void>;
}

export const sqlAiUsageStore: AiUsageStore = {
	async countToday(userId, task) {
		const rows = await queryRaw<{ total: number }>(
			`SELECT count(*)::int AS "total" FROM "AiUsage" WHERE "userId"=$1 AND "task"=$2 AND "createdAt" >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
			[userId, task],
		);
		return rows[0]?.total ?? 0;
	},
	async record(usage) {
		await executeRaw(
			`INSERT INTO "AiUsage" ("id","userId","task","provider","model","inputTokens","outputTokens","latencyMs","status") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
			[
				crypto.randomUUID(),
				usage.userId,
				usage.task,
				usage.provider,
				usage.model,
				usage.inputTokens,
				usage.outputTokens,
				usage.latencyMs,
				usage.status,
			],
		);
	},
};

export const dailyRequestLimit = () => {
	const value = Number(process.env.AI_DAILY_REQUEST_LIMIT);
	return Number.isFinite(value) && value > 0 ? Math.floor(value) : 200;
};

export const requestTimeoutMs = () => {
	const value = Number(process.env.AI_REQUEST_TIMEOUT_MS);
	return Number.isFinite(value) && value > 0 ? Math.floor(value) : 60_000;
};
