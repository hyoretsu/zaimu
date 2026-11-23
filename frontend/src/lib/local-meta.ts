import type { StorageOwner } from "./localStorage";

/**
 * Lazy facade over the IndexedDB meta store. The guest database module is large
 * (schema migrations, every local store), so startup code reaches it through a
 * dynamic import instead of pulling it into the entry bundle.
 */
export const localMeta = {
	get: async (key: string, ownerKey?: StorageOwner): Promise<unknown> =>
		(await import("./localStorage")).localMeta.get(key, ownerKey),
	set: async (key: string, value: unknown, ownerKey?: StorageOwner): Promise<void> =>
		(await import("./localStorage")).localMeta.set(key, value, ownerKey),
};
