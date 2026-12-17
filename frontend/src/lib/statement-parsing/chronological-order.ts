/**
 * Oldest statement first, which is how the server wants them: each import reconciles against the
 * cycles and pending items the previous ones left. Statements without a date keep their relative
 * order after the dated ones, since the server resolves them from the calendar of what came before.
 */
export function inChronologicalOrder<T>(items: T[], dateOf: (item: T) => string | undefined): T[] {
	return items
		.map((item, position) => ({ date: dateOf(item), item, position }))
		.toSorted((left, right) => {
			if (left.date === right.date) return left.position - right.position;
			if (!left.date) return 1;
			if (!right.date) return -1;
			return left.date < right.date ? -1 : 1;
		})
		.map(({ item }) => item);
}
