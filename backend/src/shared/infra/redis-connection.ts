import { RedisClient, type RedisOptions } from "bun";

const connectionFailures = new Set(["ERR_REDIS_CONNECTION_CLOSED", "ERR_REDIS_CONNECTION_TIMEOUT"]);
const reconnecting = new WeakMap<RedisClient, Promise<void>>();

/**
 * Bun's client reconnects after an established connection drops, but a first connection that
 * exceeds `connectionTimeout` leaves it permanently failed ("Connection has failed" for every
 * later command). Explicitly connecting again revives it; one attempt runs at a time.
 */
export function reviveRedisClient(client: RedisClient, error: unknown) {
	const code = (error as { code?: unknown } | null)?.code;
	if (typeof code !== "string" || !connectionFailures.has(code) || client.connected) return;
	if (reconnecting.has(client)) return;
	const attempt = client
		.connect()
		.catch(() => {})
		.finally(() => reconnecting.delete(client));
	reconnecting.set(client, attempt);
}

/** Redis client whose commands revive it after a failed initial connection. */
export function createRecoveringRedisClient(url: string | undefined, options: RedisOptions = {}) {
	const client = new RedisClient(url, { autoReconnect: true, connectionTimeout: 2_000, ...options });
	return new Proxy(client, {
		get(target, key) {
			const value = Reflect.get(target, key, target);
			if (typeof value !== "function") return value;
			return (...args: unknown[]) => {
				const result = Reflect.apply(value, target, args);
				if (result instanceof Promise)
					return result.catch(error => {
						reviveRedisClient(target, error);
						throw error;
					});
				return result;
			};
		},
	});
}
