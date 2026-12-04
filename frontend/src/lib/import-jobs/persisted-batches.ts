import type { CacheIdentity } from "../query-cache";

/** Server-side batches accepted by the API. They keep processing while the app is closed, so only the id is needed to resume. */
export interface PersistedBatch {
	batchId: string;
	fileNames: string[];
	identity: CacheIdentity;
	label: string;
}

const storageKey = "zaimu:import-batches";

export function listPersistedBatches(): PersistedBatch[] {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
		return Array.isArray(parsed) ? (parsed as PersistedBatch[]) : [];
	} catch {
		return [];
	}
}

function write(batches: PersistedBatch[]) {
	try {
		localStorage.setItem(storageKey, JSON.stringify(batches));
	} catch {}
}

export function persistBatch(batch: PersistedBatch) {
	write([...listPersistedBatches().filter(item => item.batchId !== batch.batchId), batch]);
}

export function forgetBatch(batchId: string) {
	write(listPersistedBatches().filter(item => item.batchId !== batchId));
}
