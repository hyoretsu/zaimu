import type { UseQueryResult } from "@tanstack/react-query";

/**
 * Whether a query failed and has nothing to show, including while it is being retried: a refetch without data goes
 * back to `pending`, which would otherwise take the failure off the screen until the attempt settles.
 */
export const isQueryUnavailable = (query: Pick<UseQueryResult, "data" | "errorUpdateCount">) =>
	query.data === undefined && query.errorUpdateCount > 0;
