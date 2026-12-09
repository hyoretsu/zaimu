const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export const DEFAULT_STATEMENT_DAY = 10;
export const DEFAULT_DUE_DAY = 17;

/** Day of the month moved by `delta`, wrapping between 1 and 31. */
export const stepDay = (day: number, delta: number) => ((((day - 1 + delta) % 31) + 31) % 31) + 1;

/** The given day in that month, or the month's last day when it is shorter. */
function dayIn(year: number, month: number, day: number) {
	const first = new Date(year, month, 1);
	const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
	return new Date(first.getFullYear(), first.getMonth(), Math.min(day, lastDay));
}

const shortDate = (date: Date) => `${date.getDate()} ${MONTHS[date.getMonth()]}`;

/**
 * Next statement closing after `today` and the due date of that statement, as "10 dez". The due date falls in the
 * closing month when its day comes after the closing day, otherwise in the following month.
 */
export function nextCardDates(statementDay: number, dueDay: number, today = new Date()) {
	const thisMonth = dayIn(today.getFullYear(), today.getMonth(), statementDay);
	const close =
		thisMonth.getDate() <= today.getDate()
			? dayIn(today.getFullYear(), today.getMonth() + 1, statementDay)
			: thisMonth;
	const due = dayIn(close.getFullYear(), close.getMonth() + (dueDay > statementDay ? 0 : 1), dueDay);
	return { close: shortDate(close), due: shortDate(due) };
}

/** Keeps at most four digits; a pasted full number keeps its last four. */
export function lastFourInput(next: string, previous: string) {
	const digits = next.replace(/\D/g, "");
	return digits.length - previous.length > 1 ? digits.slice(-4) : digits.slice(0, 4);
}
