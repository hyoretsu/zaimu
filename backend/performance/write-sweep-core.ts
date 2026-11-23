/**
 * Write probes (plan 0018): deterministic setup, measured writes and cleanup for mutating routes that
 * the dedicated fixture can exercise without changing its base state. Network access is injected so
 * every failure path (missing metrics, cleanup after failure, mutation of base state) is unit tested.
 */
import { captureRequest, completeMetrics, percentile, type RequestSample, runConcurrent } from "./runner";

export type ProbeCall = (
	action: string,
	route: string,
	method?: string,
	body?: unknown,
	measured?: boolean,
) => Promise<unknown>;
export interface ProbeContext {
	call: ProbeCall;
	/** Unique, user-scoped label for records created by one iteration. */
	label: string;
	index: number;
	user: number;
	/** Present only for probes with `sizes`: how many items this iteration writes. */
	size: number;
	/** Replaces the fixture prefix so each identity only touches its own records. */
	path: (value: string) => string;
	/** Registers cleanup; runs last-in-first-out in `finally`, never inside measured latency. */
	defer: (name: string, operation: () => Promise<unknown>) => void;
}
export interface WriteProbe {
	name: string;
	/** `METHOD /template` of every inventory route this probe measures. */
	routes: string[];
	/** Actions that must be measured, in every iteration, for the probe to pass. */
	actions: string[];
	/** Explicit budget for actions that are not plain CRUD (default 1000 ms). */
	budgetMs?: number;
	/** Small and large input sizes, used to measure growth of queries and rows per item. */
	sizes?: [number, number];
	/** Measured action that receives the input size. */
	amplifiedAction?: string;
	/** Largest tolerated marginal queries per extra item before the probe is flagged. */
	maxMarginalQueriesPerItem?: number;
	run: (context: ProbeContext) => Promise<void>;
}
export interface RowCounter {
	snapshot: () => Promise<number>;
}
export interface ProbeSample extends RequestSample {
	action: string;
	index: number;
	user: number;
	size: number;
	rowsWritten?: number | null;
}
export interface ProbeContextOptions {
	base: URL;
	cookies: string[];
	iterations: number;
	load: number;
	requester?: typeof fetch;
	rows?: RowCounter;
}

const record = (value: unknown): Record<string, unknown> => {
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw new Error("Expected response object");
	return value as Record<string, unknown>;
};
export const idOf = (value: unknown) => {
	const row = record(Array.isArray(value) ? value[0] : value);
	const id = row.id;
	if (typeof id !== "string" || !id) throw new Error("Missing created record identity");
	return id;
};
export { record };

const median = (values: number[]) => percentile(values, 0.5);

export interface Amplification {
	action: string;
	small: { size: number; medianQueries: number | null; medianRows: number | null; p95Ms: number };
	large: { size: number; medianQueries: number | null; medianRows: number | null; p95Ms: number };
	marginalQueriesPerItem: number | null;
	marginalRowsPerItem: number | null;
	flagged: boolean;
	/** Why the verdict is not a measurement (missing metrics are never zero). */
	incomplete: string | null;
}

/** Growth of work between a small and a larger input; null metrics make the verdict incomplete. */
export function amplification(
	samples: ProbeSample[],
	action: string,
	sizes: [number, number],
	maxMarginalQueriesPerItem: number,
): Amplification {
	const group = (size: number) => {
		const rows = samples.filter(sample => sample.action === action && sample.size === size);
		const queries = rows.map(row => row.queries);
		const written = rows
			.map(row => row.rowsWritten ?? null)
			.filter((value): value is number => value !== null);
		return {
			complete: rows.length > 0 && queries.every(value => value !== null),
			medianQueries:
				queries.every(value => value !== null) && rows.length ? median(queries as number[]) : null,
			medianRows: written.length ? median(written) : null,
			p95Ms: rows.length
				? percentile(
						rows.map(row => row.durationMs),
						0.95,
					)
				: Number.NaN,
			size,
		};
	};
	const small = group(sizes[0]);
	const large = group(sizes[1]);
	const marginal = (a: number | null, b: number | null) =>
		a === null || b === null ? null : (b - a) / (sizes[1] - sizes[0]);
	const marginalQueriesPerItem = marginal(small.medianQueries, large.medianQueries);
	const incomplete =
		!small.complete || !large.complete || marginalQueriesPerItem === null
			? "queries missing for at least one input size"
			: null;
	return {
		action,
		flagged: marginalQueriesPerItem === null || marginalQueriesPerItem > maxMarginalQueriesPerItem,
		incomplete,
		large: {
			medianQueries: large.medianQueries,
			medianRows: large.medianRows,
			p95Ms: large.p95Ms,
			size: large.size,
		},
		marginalQueriesPerItem,
		marginalRowsPerItem: marginal(small.medianRows, large.medianRows),
		small: {
			medianQueries: small.medianQueries,
			medianRows: small.medianRows,
			p95Ms: small.p95Ms,
			size: small.size,
		},
	};
}

export async function runWriteProbe(probe: WriteProbe, options: ProbeContextOptions) {
	const startedAt = performance.now();
	const sizes = probe.sizes ?? [1];
	const total = options.iterations * sizes.length;
	const budgetMs = probe.budgetMs ?? 1000;
	const samples: ProbeSample[] = [];
	const errors: { index: number; user: number; phase: string; error: string }[] = [];
	await runConcurrent(total, options.load, async (index, user) => {
		const size = sizes[index % sizes.length]!;
		const prefix = user === 0 ? "perf-" : `p${user}-`;
		const path = (value: string) => value.replaceAll("perf-", prefix);
		const cleanups: { name: string; operation: () => Promise<unknown> }[] = [];
		const call: ProbeCall = async (action, route, method = "GET", body, measured = true) => {
			const countRows =
				measured && options.rows && options.load === 1 && probe.amplifiedAction === action;
			const before = countRows ? await options.rows!.snapshot() : null;
			const result = await captureRequest(
				new URL(path(route), options.base),
				{
					headers: { "content-type": "application/json", cookie: options.cookies[user]! },
					method,
					...(body === undefined ? {} : { body: JSON.stringify(body).replaceAll("perf-", prefix) }),
				},
				options.requester,
			);
			if (measured) {
				const rowsWritten = countRows ? (await options.rows!.snapshot()) - before! : null;
				samples.push({ ...result.sample, action, index, rowsWritten, size, user });
			}
			if (result.sample.status < 200 || result.sample.status >= 300 || result.sample.error)
				throw new Error(`${action}: HTTP ${result.sample.status}`);
			return result.text ? (JSON.parse(result.text) as unknown) : null;
		};
		try {
			await probe.run({
				call,
				defer: (name, operation) => void cleanups.push({ name, operation }),
				index,
				label: `Performance ${probe.name} ${crypto.randomUUID().slice(0, 8)}`,
				path,
				size,
				user,
			});
		} catch (error) {
			errors.push({
				error: error instanceof Error ? error.message : "scenario-error",
				index,
				phase: "scenario",
				user,
			});
		} finally {
			for (const { name, operation } of cleanups.toReversed())
				try {
					await operation();
				} catch (error) {
					errors.push({
						error: `${name}: ${error instanceof Error ? error.message : "cleanup-error"}`,
						index,
						phase: "cleanup",
						user,
					});
				}
		}
	});
	const grouped = Map.groupBy(samples, sample => sample.action);
	const actions = Object.fromEntries(
		[...grouped].map(([action, rows]) => {
			const p95Ms = percentile(
				rows.map(row => row.durationMs),
				0.95,
			);
			return [
				action,
				{
					businessQueries: rows.every(row => row.businessQueries !== null)
						? Math.max(...rows.map(row => row.businessQueries!))
						: null,
					bytes: Math.max(...rows.map(row => row.bytes)),
					count: rows.length,
					maxQueries: rows.every(row => row.queries !== null)
						? Math.max(...rows.map(row => row.queries!))
						: null,
					p50Ms: median(rows.map(row => row.durationMs)),
					p95Ms,
					p99Ms: percentile(
						rows.map(row => row.durationMs),
						0.99,
					),
					passed:
						rows.length === total &&
						rows.every(row => row.status >= 200 && row.status < 300 && completeMetrics(row)) &&
						p95Ms < budgetMs,
				},
			];
		}),
	);
	const amplified =
		probe.sizes && probe.amplifiedAction
			? amplification(samples, probe.amplifiedAction, probe.sizes, probe.maxMarginalQueriesPerItem ?? 2)
			: null;
	return {
		actions,
		amplification: amplified,
		elapsedMs: performance.now() - startedAt,
		errors,
		expectedActions: probe.actions,
		p95Ms: samples.length
			? percentile(
					samples.map(row => row.durationMs),
					0.95,
				)
			: null,
		// Amplification is reported and flagged, but never decides latency/coverage on its own:
		// a missing action, missing metric, error or failed cleanup always prevents `passed`.
		passed:
			!errors.length &&
			samples.length > 0 &&
			probe.actions.every(action => actions[action]?.passed) &&
			Object.values(actions).every(action => action.passed),
		samples,
		throughputPerSecond: (total * 1000) / (performance.now() - startedAt),
	};
}
