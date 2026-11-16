/**
 * Merges repeated sweep reports into per-route medians and the ranked tables.
 *   bun backend/performance/sweep-merge.ts out.json run1.json run2.json run3.json
 */
import {
	failures,
	formatRow,
	hotOffenders,
	mergeRuns,
	rankLargestPayload,
	rankMostQueries,
	rankSlowestCold,
	type RouteResult,
} from "./sweep-core";

const [output, ...inputs] = process.argv.slice(2);
if (!output || inputs.length < 1) throw new Error("usage: sweep-merge.ts <out.json> <run.json>...");
const reports = await Promise.all(
	inputs.map(path => Bun.file(path).json() as Promise<{ results: RouteResult[]; skipped: unknown[] }>),
);
const results = mergeRuns(reports.map(report => report.results));
const trim = (list: RouteResult[]) => list.map(item => ({ ...item, row: formatRow(item) }));
const merged = {
	generatedAt: new Date().toISOString(),
	inputs: inputs.length,
	note: "Diagnostic only: per-route medians across runs on a heavily loaded host; not acceptance evidence.",
	rankings: {
		errors: trim(failures(results)),
		hotPathOffenders: trim(hotOffenders(results)),
		largestPayload: trim(rankLargestPayload(results)),
		mostQueries: trim(rankMostQueries(results)),
		slowestColdP95: trim(rankSlowestCold(results)),
	},
	results,
	skipped: reports.at(-1)?.skipped ?? [],
};
await Bun.write(output, `${JSON.stringify(merged, null, 2)}\n`);
console.info(`${results.length} routes merged from ${inputs.length} reports -> ${output}`);
