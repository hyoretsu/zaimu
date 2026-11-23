import { describe, expect, test } from "bun:test";
import { dailyForecast, type ForecastMovement } from "./daily-forecast";
import {
	compactPlannerMovementIds,
	packPlannerMovements,
	unpackPlannerMovements,
} from "./loan-planner-movements";

const types = ["EXPENSE", "INCOME", "TRANSFER"] as const;
const accountIds = ["cash", "savings", "invest", "usd"];
function generator(seed: number) {
	let state = seed;
	return () => {
		state = (state * 1664525 + 1013904223) % 4294967296;
		return state / 4294967296;
	};
}
const uuid = (random: () => number) =>
	"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, () => Math.floor(random() * 16).toString(16));
const serialize = (days: ReturnType<typeof dailyForecast>) =>
	JSON.stringify(days.map(day => ({ ...day, balances: [...day.balances] })));

describe("planner movement id compaction", () => {
	test("forecast is byte-identical with compacted ids", () => {
		for (let seed = 1; seed <= 40; seed++) {
			const random = generator(seed);
			const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
			const movements: ForecastMovement[] = Array.from({ length: 300 }, () => {
				const day = String(1 + Math.floor(random() * 6)).padStart(2, "0");
				return {
					amount: Math.round(random() * 90000) / 100 + (random() < 0.1 ? 0.1 + 0.2 : 0),
					currency: random() < 0.2 ? "USD" : "BRL",
					date: `2026-12-${day}`,
					destinationAccountId: pick(accountIds),
					destinationAmount: random() < 0.2 ? Math.round(random() * 5000) / 100 : null,
					// Few distinct uuids so ties and duplicate ids happen too.
					id: random() < 0.9 ? uuid(random) : undefined,
					originAccountId: pick(accountIds),
					recurring: random() < 0.3,
					type: pick(types),
				};
			});
			const run = (rows: ForecastMovement[]) =>
				serialize(
					dailyForecast({
						accounts: [
							{ balance: 500, currency: "BRL", id: "cash", type: "CHECKING" },
							{ balance: 800, currency: "BRL", id: "savings", type: "SAVINGS" },
							{ balance: 300, currency: "BRL", id: "invest", type: "INVESTMENT" },
							{ balance: 100, currency: "USD", id: "usd", type: "CHECKING" },
						],
						currency: "BRL",
						from: "2026-12-01",
						movements: rows,
						netYield: (account, balance) => (account.type === "SAVINGS" ? balance * 0.0003 : 0),
						primaryAccountId: "cash",
						rate: source => (source === "USD" ? 5.37 : 1),
						through: "2026-12-07",
					}),
				);
			expect(run(compactPlannerMovementIds(movements))).toBe(run(movements));
		}
	});
	test("ids shrink to fixed-width ranks and stay order-preserving", () => {
		const random = generator(7);
		const rows = Array.from({ length: 1200 }, () => ({
			amount: 1,
			date: "2026-12-01",
			id: uuid(random),
			type: "EXPENSE" as const,
		}));
		const compact = compactPlannerMovementIds(rows);
		expect(new Set(compact.map(row => row.id!.length))).toEqual(new Set([4]));
		const byOriginal = rows.map((row, index) => [row.id, compact[index]!.id!] as const);
		expect(byOriginal.toSorted((a, b) => a[0]!.localeCompare(b[0]!)).map(item => item[1])).toEqual(
			byOriginal.map(item => item[1]).toSorted((a, b) => a.localeCompare(b)),
		);
	});
});

describe("planner movement packing", () => {
	test("round-trips movements in order, with and without ids", () => {
		const movements: ForecastMovement[] = [
			{
				amount: 10.5,
				currency: "BRL",
				date: "2026-12-01",
				destinationAccountId: "a",
				originAccountId: null,
				recurring: true,
				type: "INCOME",
			},
			{
				amount: 3,
				currency: "USD",
				date: "2026-12-01",
				id: "01",
				originAccountId: "a",
				type: "EXPENSE",
			},
			{
				amount: 7,
				currency: "BRL",
				date: "2026-12-02",
				destinationAccountId: "a",
				originAccountId: null,
				recurring: true,
				type: "INCOME",
			},
			{ amount: 2, date: "2026-12-02", recurringAmount: 5, type: "EXPENSE" },
		];
		const packed = packPlannerMovements(movements);
		expect(packed.shapes).toHaveLength(3);
		expect(unpackPlannerMovements(JSON.parse(JSON.stringify(packed)))).toEqual(movements);
	});
});
