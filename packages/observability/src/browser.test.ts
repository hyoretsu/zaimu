import { expect, test } from "bun:test";
import { fetchSpanName } from "./browser";

test("fetch spans are named by method and path with identifiers collapsed", () => {
	expect(
		fetchSpanName("get", new URL("http://x/accounts/0198a3f2-77aa-7c11-9a7e-2d1e5f0a1b2c/statements")),
	).toBe("GET /accounts/:id/statements");
	expect(fetchSpanName("POST", new URL("http://x/transactions?secret=1"))).toBe("POST /transactions");
});
