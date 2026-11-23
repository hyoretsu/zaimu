/**
 * Records route results from a complete acceptance report into coverage.json.
 *
 *   bun backend/performance/coverage-write.ts /tmp/zaimu-performance-result.json
 *
 * Refuses diagnostic or stale-fingerprint reports; only samples with complete metrics can pass.
 */
import { applyMeasuredCoverage, coverageAccounting } from "./coverage";
import { assertInventoryCurrent } from "./inventory-schema";
import { inventorySourceHash } from "./inventory-source";

export function recordCoverage(
	recorded: Parameters<typeof applyMeasuredCoverage>[0] & { sourceHash?: string },
	report: { diagnostic?: boolean; results?: Record<string, unknown> },
	currentHash: string,
) {
	assertInventoryCurrent(recorded, currentHash);
	if (report.diagnostic !== false)
		throw new Error("Only a non-diagnostic acceptance report can update coverage");
	if (!report.results || !Object.keys(report.results).length) throw new Error("Report has no results");
	return applyMeasuredCoverage(recorded, report.results, { diagnostic: false });
}

if (import.meta.main) {
	const path = process.argv[2];
	if (!path) throw new Error("usage: coverage-write.ts <acceptance-report.json>");
	const target = new URL("./coverage.json", import.meta.url);
	const updated = recordCoverage(
		await Bun.file(target).json(),
		await Bun.file(path).json(),
		await inventorySourceHash(),
	);
	await Bun.write(target, `${JSON.stringify(updated, null, 2)}\n`);
	console.info(JSON.stringify(coverageAccounting(updated)));
}
