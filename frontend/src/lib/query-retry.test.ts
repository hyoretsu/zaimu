import { expect, test } from "bun:test";
import { shouldRetryQuery } from "./query-retry";

test("never retries answers the server already gave", () => {
	for (const status of [400, 401, 403, 404, 429, 500]) expect(shouldRetryQuery(0, { status })).toBe(false);
});

test("retries transient gateway failures and network errors once", () => {
	expect(shouldRetryQuery(0, { status: 503 })).toBe(true);
	expect(shouldRetryQuery(0, new TypeError("Failed to fetch"))).toBe(true);
	expect(shouldRetryQuery(1, { status: 503 })).toBe(false);
	expect(shouldRetryQuery(1, new TypeError("Failed to fetch"))).toBe(false);
});
