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
