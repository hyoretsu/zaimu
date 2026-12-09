import { describe, expect, test } from "bun:test";
import { FakeProvider } from "../infra/FakeProvider";
import { createAiGateway } from "./ai-gateway";
import { normalizeMerchants, sanitizeMerchant } from "./merchant-normalization";

const store = new Map<string, unknown>();
const cache = {
	cacheGet: async (_u: string, _t: string, key: string) => store.get(key) as never,
	cacheSet: async (_u: string, _t: string, key: string, value: unknown) => {
		store.set(key, value);
	},
};

describe("sanitizeMerchant", () => {
	test("clamps confidence and falls back when the name is unusable", () => {
		expect(sanitizeMerchant("X", "  Mercado   Livre ", 3)).toEqual({
			confidence: 1,
			name: "Mercado Livre",
		});
		expect(sanitizeMerchant("PAG*X  1", "   ", 0.9)).toEqual({ confidence: 0, name: "PAG*X 1" });
		expect(sanitizeMerchant("X", "a".repeat(121), 0.9).confidence).toBe(0);
	});
});

describe("normalizeMerchants", () => {
	test("dedupes by normalized name, caches and keeps request order", async () => {
		const provider = new FakeProvider({
			object: () => ({ results: [{ confidence: 0.9, index: 0, name: "Mercado Livre" }] }),
		});
		const gateway = createAiGateway({
			dailyLimit: () => 100,
			isEnabled: async () => true,
			provider: () => provider,
			usage: { countToday: async () => 0, record: async () => undefined },
		});
		const names = ["PAG*MERCADOLIVRE", "pag*mercadolivre ", "Outro"];
		const result = await normalizeMerchants("u", names, { ...cache, gateway });
		expect(result.map(entry => entry.original)).toEqual(names);
		expect(result[1]).toMatchObject({ confidence: 0.9, name: "Mercado Livre" });
		expect(result[2]).toMatchObject({ confidence: 0, name: "Outro" });
		expect(provider.objectRequests).toHaveLength(1);
		await normalizeMerchants("u", ["PAG*MERCADOLIVRE"], { ...cache, gateway });
		expect(provider.objectRequests).toHaveLength(1);
	});
});
