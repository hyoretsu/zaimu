/** Number of PDFs parsed at once: leave one core for the UI, cap memory (each PDF.js worker holds its document). */
export function statementParseConcurrency(cores = globalThis.navigator?.hardwareConcurrency ?? 2) {
	return Math.max(1, Math.min(4, cores - 1));
}

/**
 * Starts every task through a bounded pool and returns one promise per task, in input order.
 * Each promise settles as soon as its own task does, so callers can consume results in order
 * while later tasks are still running.
 */
export function runConcurrently<T, R>(
	items: readonly T[],
	limit: number,
	task: (item: T, index: number) => Promise<R>,
) {
	const results = items.map(() => Promise.withResolvers<R>());
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const index = next++;
			try {
				results[index]!.resolve(await task(items[index]!, index));
			} catch (error) {
				results[index]!.reject(error);
			}
		}
	};
	for (let slot = 0; slot < Math.min(limit, items.length); slot++) void worker();
	return results.map(result => result.promise);
}
