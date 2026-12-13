import type { QueryClient } from "@tanstack/react-query";
import { apiUrl } from "./auth-client";
import { activeCurrency } from "./currency-context";
import { invalidateMutationCache } from "./mutation-cache";
import type { CacheIdentity } from "./query-cache";
import { type CacheOperations, realtimeCacheOperations } from "./realtime-operations";
import { createYieldRecalculationToast } from "./yield-recalculation-toast";

const flushDelayMs = 300;

/** Called with the pushed data, or without it after a stream (re)connect, when pushes may have been lost. */
type BatchListener = (payload?: unknown) => void;
const batchListeners = new Map<string, Set<BatchListener>>();
const allBatchListeners = () => [...batchListeners.values()].flatMap(listeners => [...listeners]);

/** Calls `listener` when the worker reports progress on the batch, and after every stream (re)connect. */
export function onImportBatchProgress(batchId: string, listener: BatchListener) {
	const listeners = batchListeners.get(batchId) ?? new Set<BatchListener>();
	listeners.add(listener);
	batchListeners.set(batchId, listeners);
	return () => {
		listeners.delete(listener);
		if (listeners.size === 0) batchListeners.delete(batchId);
	};
}

let streamConnected = false;
/** Whether pushes currently arrive: pollers may relax to a slow safety interval only while this holds. */
export const isRealtimeConnected = () => streamConnected;

export interface BankSyncRealtimeEvent {
	aggregateId?: string;
	aggregateType: string;
	eventType?: string;
	payload?: unknown;
}
/** Called with each bank sync push, or without one after a stream (re)connect, when pushes may have been lost. */
type BankSyncListener = (event?: BankSyncRealtimeEvent) => void;
const bankSyncListeners = new Set<BankSyncListener>();

/** Bank sync runs and connections (`bankSyncRun`, `bankSyncConnection`) pushed by the worker. */
export function onBankSyncEvent(listener: BankSyncListener) {
	bankSyncListeners.add(listener);
	return () => {
		bankSyncListeners.delete(listener);
	};
}

// How long a request's echo may take to come back through the outbox, worker and stream.
const localEchoTtlMs = 120_000;
const localEchoes = new Map<string, number>();

/**
 * Marks a write whose result this client already put in its cache: the realtime event the server sends
 * for it (same `x-correlation-id`) then refetches nothing here. Other tabs and devices still refetch.
 */
export function expectLocalEcho(correlationId: string) {
	const now = Date.now();
	for (const [id, expiresAt] of localEchoes) if (expiresAt <= now) localEchoes.delete(id);
	localEchoes.set(correlationId, now + localEchoTtlMs);
}

const isLocalEcho = (correlationId: string | undefined) =>
	!!correlationId && (localEchoes.get(correlationId) ?? 0) > Date.now();

/** Refetch the domains touched by background work (worker jobs) that finish after the HTTP response. */
export function connectRealtimeInvalidation(
	client: QueryClient,
	identity: CacheIdentity,
	getIdentity: () => CacheIdentity | null,
) {
	const source = new EventSource(`${apiUrl}/realtime/stream`, { withCredentials: true });
	const yieldToast = createYieldRecalculationToast();
	const pending = new Set<CacheOperations[number]>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const flush = () => {
		timer = undefined;
		const cacheOperations = [...pending];
		pending.clear();
		void invalidateMutationCache(
			client,
			{ currency: activeCurrency(), identity },
			{ cacheOperations },
			getIdentity,
		).catch(() => undefined);
	};
	// Progress pushed while the stream was down is lost, so waiters re-read on every (re)connect.
	source.addEventListener("ready", () => {
		streamConnected = true;
		for (const listener of allBatchListeners()) listener();
		for (const listener of bankSyncListeners) listener();
	});
	source.addEventListener("error", () => {
		streamConnected = false;
	});
	source.addEventListener("domain", event => {
		const { aggregateId, aggregateType, correlationId, eventType, payload } = JSON.parse(
			(event as MessageEvent<string>).data,
		) as {
			aggregateId?: string;
			aggregateType: string;
			correlationId?: string;
			eventType?: string;
			payload?: unknown;
		};
		if (aggregateType === "yieldRecalculation") {
			if (eventType === "started") yieldToast.start(aggregateId);
			else if (eventType === "failed") yieldToast.fail(aggregateId);
			else yieldToast.finish(aggregateId);
			return;
		}
		if (aggregateType === "financialAccount" && eventType === "yieldRecalculated")
			yieldToast.finish(aggregateId);
		if (aggregateType === "importBatch" || aggregateType === "creditCardImportFile") {
			for (const listener of batchListeners.get(aggregateId ?? "") ?? []) listener(payload);
			return;
		}
		if (aggregateType === "bankSyncRun" || aggregateType === "bankSyncConnection") {
			for (const listener of bankSyncListeners)
				listener({ aggregateId, aggregateType, eventType, payload });
			return;
		}
		if (isLocalEcho(correlationId)) return;
		for (const operation of realtimeCacheOperations(aggregateType, { eventType, payload }))
			pending.add(operation);
		if (pending.size > 0) timer ??= setTimeout(flush, flushDelayMs);
	});
	return () => {
		clearTimeout(timer);
		yieldToast.dispose();
		streamConnected = false;
		source.close();
	};
}
