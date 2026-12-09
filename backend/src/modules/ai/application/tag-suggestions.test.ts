import { describe, expect, test } from "bun:test";
import { FakeProvider } from "../infra/FakeProvider";
import { createAiGateway } from "./ai-gateway";
import { sanitizeSuggestedTags, suggestTags } from "./tag-suggestions";

const memoryCache = () => {
	const store = new Map<string, unknown>();
	return {
		cacheGet: async (_u: string, _t: string, key: string) => store.get(key) as never,
		cacheSet: async (_u: string, _t: string, key: string, value: unknown) => {
			store.set(key, value);
		},
	};
};
const gatewayFor = (provider: FakeProvider) =>
	createAiGateway({
		dailyLimit: () => 100,
		isEnabled: async () => true,
		provider: () => provider,
		usage: { countToday: async () => 0, record: async () => undefined },
	});

describe("sanitizeSuggestedTags", () => {
	test("reuses vocabulary spelling, flags new text, drops blanks, repeats and long text", () => {
		const result = sanitizeSuggestedTags(
			["  mercado ", "Mercado", "Nova  tag", "", "x".repeat(51)],
			["Mercado"],
		);
		expect(result).toEqual([
			{ isNew: false, text: "Mercado" },
			{ isNew: true, text: "Nova tag" },
		]);
	});

	test("caps at 20 tags", () => {
		const raw = Array.from({ length: 30 }, (_, index) => `t${index}`);
		expect(sanitizeSuggestedTags(raw, [])).toHaveLength(20);
	});
});

describe("suggestTags", () => {
	test("sends each merchant once, caches it and never marks vocabulary tags as new", async () => {
		const provider = new FakeProvider({
			object: () => ({ items: [{ index: 0, merchantName: "Mercado Bom", tags: ["mercado", "Casa"] }] }),
		});
		const deps = { ...memoryCache(), gateway: gatewayFor(provider), vocabulary: async () => ["Mercado"] };
		const items = [
			{ description: "COMPRA MERCADO BOM 1", key: "a", merchant: "Mercado Bom" },
			{ description: "COMPRA MERCADO BOM 2", key: "b", merchant: "  mercado   bom " },
		];
		const first = await suggestTags("u", items, deps);
		expect(first.map(entry => entry.key)).toEqual(["a", "b"]);
		expect(first[1]?.tags).toEqual([
			{ isNew: false, text: "Mercado" },
			{ isNew: true, text: "Casa" },
		]);
		expect(first[0]?.merchantName).toBe("Mercado Bom");
		expect(provider.objectRequests).toHaveLength(1);
		expect(JSON.parse(provider.objectRequests[0]?.input as string).items).toHaveLength(1);

		await suggestTags("u", items, deps);
		expect(provider.objectRequests).toHaveLength(1);
	});

	test("ignores out-of-range indexes and redacts sensitive input", async () => {
		const provider = new FakeProvider({ object: () => ({ items: [{ index: 9, tags: ["x"] }] }) });
		const deps = { ...memoryCache(), gateway: gatewayFor(provider), vocabulary: async () => [] };
		const result = await suggestTags("u", [{ description: "PIX fulano@example.com", key: "k" }], deps);
		expect(result).toEqual([{ key: "k", tags: [] }]);
		expect(provider.objectRequests[0]?.input as string).not.toContain("fulano@example.com");
	});
});
