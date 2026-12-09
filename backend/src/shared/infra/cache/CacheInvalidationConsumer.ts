import { namespacesForEvent } from "~/shared/application/cache-invalidation";
import type { EventEnvelope } from "~/shared/application/events";
import { type UserEventBus, userEventBus } from "../realtime";
import type { DistributedCache } from "./DistributedCache";

/** Global invalidations arrive in bursts (one per history unit): retire the cache at most once per window. */
export const GLOBAL_INVALIDATION_WINDOW_MS = 5_000;

const isGlobalInvalidation = (event: EventEnvelope) =>
	event.aggregateType === "cache" && event.eventType === "invalidate-all";

/**
 * Events appended by the HTTP data-consistency hook (payload carries the request's method and path). Only
 * these echo a write the client already applied; derived worker events reuse correlation ids too.
 */
const isRequestEcho = (event: EventEnvelope) =>
	typeof event.payload === "object" &&
	event.payload !== null &&
	"pathname" in event.payload &&
	"method" in event.payload;

export class CacheInvalidationConsumer {
	private window: { pending: boolean; timer: ReturnType<typeof setTimeout> } | undefined;
	constructor(
		private readonly cache: Pick<DistributedCache, "finishWrite"> &
			Partial<Pick<DistributedCache, "invalidateAll">>,
		private readonly realtime: Pick<UserEventBus, "publish"> = userEventBus,
		private readonly globalWindowMs = GLOBAL_INVALIDATION_WINDOW_MS,
	) {}
	/** Leading edge runs now; events inside the window collapse into one trailing run, so none is lost. */
	private async invalidateAll() {
		if (this.window) {
			this.window.pending = true;
			return;
		}
		const window = { pending: false, timer: undefined as unknown as ReturnType<typeof setTimeout> };
		this.window = window;
		const close = () => {
			if (this.window !== window) return;
			if (!window.pending) {
				this.window = undefined;
				return;
			}
			window.pending = false;
			window.timer = setTimeout(close, this.globalWindowMs);
			void this.cache
				.invalidateAll?.()
				.catch(error => console.error("Trailing global cache invalidation failed", error));
		};
		window.timer = setTimeout(close, this.globalWindowMs);
		await this.cache.invalidateAll?.();
	}
	/** Runs a pending trailing invalidation now (worker shutdown) so a burst's last event is never dropped. */
	async flush() {
		const window = this.window;
		if (!window) return;
		clearTimeout(window.timer);
		this.window = undefined;
		if (window.pending) await this.cache.invalidateAll?.();
	}
	async handle(event: EventEnvelope) {
		if (isGlobalInvalidation(event)) return this.invalidateAll();
		const namespaces = namespacesForEvent(event);
		if (namespaces.length === 0) return;
		await Promise.all(event.userIds.map(userId => this.cache.finishWrite(userId, namespaces)));
		// Clients refetch once the server cache is fresh; a lost push only delays them until the next load.
		await this.realtime
			.publish(event.userIds, {
				aggregateId: event.aggregateId,
				aggregateType: event.aggregateType,
				...(isRequestEcho(event) && { correlationId: event.correlationId }),
				eventType: event.eventType,
			})
			.catch(error => console.warn("Failed to publish realtime event", error));
	}
}
