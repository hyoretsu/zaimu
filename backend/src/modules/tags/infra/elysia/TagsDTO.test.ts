import { expect, test } from "bun:test";
import Elysia from "elysia";
import { TagPageReturn } from "./TagsDTO";

test("tag pages validate after serialization", async () => {
	const page = { hasMore: false, items: [{ name: "Alimentação" }], nextCursor: null };
	const app = new Elysia().get("/", () => JSON.parse(JSON.stringify(page)), { response: TagPageReturn });
	const response = await app.handle(new Request("http://localhost/"));
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual(page);
});
