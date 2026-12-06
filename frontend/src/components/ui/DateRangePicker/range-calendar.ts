export const MONTHS = [
	"Janeiro",
	"Fevereiro",
	"Março",
	"Abril",
	"Maio",
	"Junho",
	"Julho",
	"Agosto",
	"Setembro",
	"Outubro",
	"Novembro",
	"Dezembro",
];
const SHORT_MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

export interface CalendarRange {
	end: Date | null;
	start: Date | null;
}

export const dayKey = (date: Date) => date.getFullYear() * 10000 + date.getMonth() * 100 + date.getDate();
export const makeDate = (year: number, month: number, day: number) => new Date(year, month, day);
const formatShort = (date: Date, withYear: boolean) =>
	`${date.getDate()} ${SHORT_MONTHS[date.getMonth()]}${withYear ? ` ${date.getFullYear()}` : ""}`;

/** Selection rule: first click starts a range, the second ends it (swapping when earlier). */
export function pickDate(range: CalendarRange, date: Date): CalendarRange {
	if (!range.start || range.end) return { end: null, start: date };
	if (dayKey(date) < dayKey(range.start)) return { end: range.start, start: date };
	return { end: date, start: range.start };
}

export function presetRanges(today: Date) {
	const year = today.getFullYear();
	const month = today.getMonth();
	const day = today.getDate();
	const ago = (days: number) => makeDate(year, month, day - days);
	return [
		{ end: today, label: "Hoje", start: today },
		{ end: today, label: "Últimos 7 dias", start: ago(6) },
		{ end: today, label: "Últimos 30 dias", start: ago(29) },
		{ end: makeDate(year, month + 1, 0), label: "Este mês", start: makeDate(year, month, 1) },
		{ end: makeDate(year, month, 0), label: "Mês passado", start: makeDate(year, month - 1, 1) },
		{ end: makeDate(year, 11, 31), label: "Este ano", start: makeDate(year, 0, 1) },
	];
}

export function summarizeRange({ end, start }: CalendarRange) {
	if (start && end) {
		const days = Math.round((end.getTime() - start.getTime()) / 864e5) + 1;
		const sameYear = start.getFullYear() === end.getFullYear();
		return {
			complete: true,
			days,
			hint: `${days} ${days === 1 ? "dia" : "dias"}`,
			label:
				days === 1
					? formatShort(start, true)
					: `${formatShort(start, !sameYear)} – ${formatShort(end, true)}`,
		};
	}
	return {
		complete: false,
		days: 0,
		hint: start ? "Selecione a data final" : "Selecione a data inicial",
		label: start ? `${formatShort(start, true)} – …` : "Nenhum período",
	};
}
