import type { TransferSuggestionPair } from "./types";

const timePattern = /^(?<hours>[01]\d|2[0-3]):(?<minutes>[0-5]\d)/;

const minutesOfDay = (time: string | null | undefined) => {
	const groups = time?.match(timePattern)?.groups;
	return groups ? Number(groups.hours) * 60 + Number(groups.minutes) : null;
};

export type TimeGapTone = "apart" | "same" | "unknown";

/** Minutes between the two sides of a pair, shown as "Mesmo horário" or "N min de diferença". */
export function timeGap(left: string | null | undefined, right: string | null | undefined) {
	const start = minutesOfDay(left);
	const end = minutesOfDay(right);
	if (start === null || end === null) return { label: "Sem horário", tone: "unknown" as TimeGapTone };
	const minutes = Math.abs(start - end);
	return minutes === 0
		? { label: "Mesmo horário", tone: "same" as TimeGapTone }
		: { label: `${minutes} min de diferença`, tone: "apart" as TimeGapTone };
}

export const pairKey = ({ counterpart, transaction }: TransferSuggestionPair) =>
	`${transaction.id}-${counterpart.id}`;

export const formatPairCount = (count: number) => `${count} ${count === 1 ? "par" : "pares"}`;

/** Newest day first; pairs on the same day keep their original order. */
export const sortPairsNewestFirst = (pairs: TransferSuggestionPair[]) =>
	pairs.toSorted((left, right) =>
		right.transaction.date.slice(0, 10).localeCompare(left.transaction.date.slice(0, 10)),
	);
