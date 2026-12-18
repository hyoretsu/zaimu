/** Calendar day before a YYYY-MM-DD date. */
export function previousDay(date: string) {
	const day = new Date(`${date}T12:00:00Z`);
	day.setUTCDate(day.getUTCDate() - 1);
	return day.toISOString().slice(0, 10);
}
