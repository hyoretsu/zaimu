import type { RecurrenceUnit } from "@zaimu/finance/recurrence";

const SINGLE: Record<RecurrenceUnit, string> = {
	DAY: "Diária",
	MONTH: "Mensal",
	WEEK: "Semanal",
	YEAR: "Anual",
};
const PLURAL: Record<RecurrenceUnit, string> = { DAY: "dias", MONTH: "meses", WEEK: "semanas", YEAR: "anos" };

/** Short cadence of a recurrence, e.g. "Mensal" or "A cada 2 semanas". */
export function recurrenceCadence({ interval, unit }: { interval?: number | null; unit: RecurrenceUnit }) {
	const every = interval && interval > 1 ? interval : 1;
	return every === 1 ? SINGLE[unit] : `A cada ${every} ${PLURAL[unit]}`;
}
