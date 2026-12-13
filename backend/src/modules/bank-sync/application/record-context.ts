import type { NormalizedRecord } from "../domain/normalize";

/**
 * Shared by the records of one binding during a run. `claimed` holds the local entries and review items already
 * bound in this run, so two bank records of identical shape (same value, minute apart) never share one entry.
 * `twins` lists the other records of the same fetched batch with the same date, value and operation.
 * `touch` hears about writes an `unchanged` outcome still made: bound entries enriched, or review drafts changed.
 */
export interface RecordContext {
	claimed: Set<string>;
	twins: readonly string[];
	touch?: (kind: "entries" | "reviews") => void;
}
const twinKey = (record: NormalizedRecord) => `${record.date}|${record.amount}|${record.operation}`;
/** Groups a fetched batch by shape so each record can tell which identical siblings exist in the same fetch. */
export function indexTwins(records: readonly NormalizedRecord[]) {
	const groups = new Map<string, string[]>();
	for (const record of records) {
		const key = twinKey(record);
		groups.set(key, [...(groups.get(key) ?? []), record.identity]);
	}
	return (record: NormalizedRecord) =>
		(groups.get(twinKey(record)) ?? []).filter(identity => identity !== record.identity);
}
