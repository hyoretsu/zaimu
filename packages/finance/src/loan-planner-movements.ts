import type { ForecastMovement } from "./daily-forecast";

/**
 * The forecast orders same-day movements of equal type by `id` (`localeCompare`), and movements
 * the planner appends itself carry no id, so ids cannot simply be dropped. Replace them with
 * fixed-width ranks that keep exactly the same relative order, which is all the engine reads.
 */
export function compactPlannerMovementIds<T extends ForecastMovement>(movements: T[]): T[] {
	const ids = [
		...new Set(movements.map(movement => movement.id).filter((id): id is string => !!id)),
	].toSorted((a, b) => a.localeCompare(b));
	const width = String(ids.length).length;
	const ranks = new Map(ids.map((id, index) => [id, String(index + 1).padStart(width, "0")]));
	return movements.map(movement => (movement.id ? { ...movement, id: ranks.get(movement.id)! } : movement));
}

/**
 * Wire form of the planner movements. A horizon of recurring entries repeats the same few
 * account/currency/type combinations thousands of times, so each distinct combination is sent
 * once and every movement becomes a `[date, amount, shape, id?]` row.
 */
export interface PackedPlannerMovements {
	rows: [string, number, number, string?][];
	shapes: Omit<ForecastMovement, "amount" | "date" | "id">[];
}

export function packPlannerMovements(movements: ForecastMovement[]): PackedPlannerMovements {
	const shapeIndexes = new Map<string, number>();
	const shapes: PackedPlannerMovements["shapes"] = [];
	const rows = movements.map(({ amount, date, id, ...shape }) => {
		const key = JSON.stringify(shape);
		let index = shapeIndexes.get(key);
		if (index === undefined) {
			index = shapes.length;
			shapeIndexes.set(key, index);
			shapes.push(shape);
		}
		return (
			id === undefined ? [date, amount, index] : [date, amount, index, id]
		) as PackedPlannerMovements["rows"][number];
	});
	return { rows, shapes };
}

export function unpackPlannerMovements(packed: PackedPlannerMovements): ForecastMovement[] {
	return packed.rows.map(([date, amount, shape, id]) => ({
		...packed.shapes[shape]!,
		amount,
		date,
		...(id === undefined ? {} : { id }),
	}));
}
