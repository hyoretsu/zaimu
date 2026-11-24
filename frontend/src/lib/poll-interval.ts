/** Poll quickly only while a counterparty can still answer; otherwise window focus and the stale time keep data fresh. */
export const ACTIVE_POLL_MS = 30_000;
export const IDLE_POLL_MS = 5 * 60_000;

export function pendingPollInterval(rows: readonly { status: string }[] | undefined) {
	return rows?.some(row => row.status === "PENDING") ? ACTIVE_POLL_MS : IDLE_POLL_MS;
}
