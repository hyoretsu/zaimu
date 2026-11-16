import { withRawTransaction } from "~/shared/infra/sql";
import type { CacheNamespace, DistributedCache } from "./DistributedCache";
import { distributedCache } from "./runtime";

export async function withWorkerCacheWrite<Result>(
	userIds: string[],
	namespaces: CacheNamespace[],
	operation: () => Promise<Result>,
	cache: Pick<DistributedCache, "beginWrite" | "finishWrite"> = distributedCache,
	transaction: (operation: () => Promise<Result>) => Promise<Result> = operation =>
		withRawTransaction(operation),
) {
	// A rolled-back transaction changed nothing and keeps the fence lease instead of advancing the generation.
	return withWorkerCacheFence(userIds, namespaces, () => transaction(operation), cache, "retain");
}

/** Fence downloads without keeping a database transaction open across network requests. */
export async function withWorkerCacheFence<Result>(
	userIds: string[],
	namespaces: CacheNamespace[],
	operation: () => Promise<Result>,
	cache: Pick<DistributedCache, "beginWrite" | "finishWrite"> = distributedCache,
	onFailure: "invalidate" | "retain" = "invalidate",
) {
	const owners = [...new Set(userIds)];
	const tokens = await Promise.all(owners.map(userId => cache.beginWrite(userId, namespaces)));
	let pendingRenewal: Promise<unknown> = Promise.resolve();
	const renewal = setInterval(() => {
		pendingRenewal = Promise.all(
			owners.map((userId, index) => cache.beginWrite(userId, namespaces, tokens[index])),
		).catch(error => console.error("Worker cache fence renewal failed", error));
	}, 30_000);
	const finish = () =>
		Promise.all(owners.map((userId, index) => cache.finishWrite(userId, namespaces, tokens[index])));
	try {
		let result: Result;
		try {
			result = await operation();
		} catch (error) {
			clearInterval(renewal);
			await pendingRenewal;
			if (onFailure === "retain") throw error;
			// The operation is not transactional, so a failure may have left partial effects: invalidate
			// like a success and release the fence. Retaining it would make every reader of these users
			// bypass the cache until the lease expires, on each retry of a failing command.
			await finish().catch(finishError =>
				console.error("Worker cache fence release failed", finishError),
			);
			throw error;
		}
		clearInterval(renewal);
		await pendingRenewal;
		await finish();
		return result;
	} finally {
		clearInterval(renewal);
	}
}
