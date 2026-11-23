import { expect, test } from "bun:test";
import { IDBFactory } from "fake-indexeddb";

test("offline network catalog serves the cached rows of the current owner only", async () => {
	Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: new IDBFactory() });
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
	Object.defineProperty(globalThis, "navigator", {
		configurable: true,
		value: { languages: ["pt-BR"], onLine: false },
	});
	const persisted = new Map<string, string>();
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		value: {
			getItem: (key: string) => persisted.get(key) ?? null,
			removeItem: (key: string) => persisted.delete(key),
			setItem: (key: string, value: string) => persisted.set(key, value),
		},
	});
	const { useAuthStore } = await import("@/stores/auth");
	const { localMeta } = await import("../localStorage");
	const { dataService } = await import("../dataService");
	useAuthStore.setState({
		isAuthenticated: true,
		isGuestMode: false,
		user: { id: "offline-owner" } as NonNullable<ReturnType<typeof useAuthStore.getState>["user"]>,
	});
	const bitcoin = {
		id: "bitcoin",
		name: "Bitcoin",
		normalizedName: "bitcoin",
		status: "APPROVED",
		userId: null,
		version: 1,
	};
	await localMeta.set("network-catalog", [bitcoin], "user:offline-owner");
	expect(await dataService.networks.getAll()).toEqual([bitcoin]);
	useAuthStore.setState({
		user: { id: "other-owner" } as NonNullable<ReturnType<typeof useAuthStore.getState>["user"]>,
	});
	expect(await dataService.networks.getAll()).toEqual([]);
});
