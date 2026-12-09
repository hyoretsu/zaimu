import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { Client } from "pg";
import { ownView } from "~/modules/auth/view-context";
import {
	creditOverviewChargeJson,
	creditOverviewPurchaseJson,
	creditOverviewRefundJson,
} from "~/modules/creditCards/application/credit-overview";
import { closeDatabase, queryRaw } from "~/shared/infra/sql";
import { installContractFixture } from "../../../../../packages/sql/tests/contract-fixture";
import { requireFixtureUrl } from "../../../../../scripts/testing/fixture";
import { seedCreditOverviewUser } from "../../creditCards/tests/credit-overview-seed";
import { type DashboardDataRange, loadDashboardRows } from "../application/load-dashboard-data";

const url = requireFixtureUrl("DATABASE_TEST_URL");
let client: Client;
const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const at = (value: string) => new Date(`${value}T12:00:00`);
const ranges: DashboardDataRange[] = [
	["2026-03-15", "2026-03-01", "2026-03-31", "2026-03-16"],
	["2026-10-04", "2026-09-01", "2026-12-31", "2026-10-05"],
	["2026-10-04", "2026-10-01", "2027-04-04", "2026-10-05"],
].map(([today, start, end, projection]) => ({
	balanceDates: [],
	comparisonEnd: at(end!),
	comparisonStart: at(start!),
	periodEnd: at(end!),
	periodStart: at(start!),
	projectionStart: at(projection!),
	today: at(today!),
}));
const legacy = ((text: string, values?: unknown[]) =>
	queryRaw(
		text
			.replaceAll(creditOverviewPurchaseJson, "to_jsonb(purchase)")
			.replaceAll(
				creditOverviewRefundJson,
				`to_jsonb(refund) || jsonb_build_object('creditCardId', purchase."creditCardId")`,
			)
			.replaceAll(
				creditOverviewChargeJson,
				`to_jsonb(charge) || jsonb_build_object('creditCardId', statement."creditCardId")`,
			),
		values,
	)) as typeof queryRaw;
const sha = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const snapshot = (loaded: Awaited<ReturnType<typeof loadDashboardRows>>) => ({
	...loaded,
	projectedStatements: loaded.projectedStatements,
	projectStatements: loaded.projectStatements?.(amount => amount as never),
});

beforeAll(async () => {
	client = new Client({ connectionString: url });
	await client.connect();
	await installContractFixture(
		client,
		await Bun.file(
			new URL("../../../../../packages/sql/out/prisma/contract.json", import.meta.url),
		).json(),
	);
	await client.query("SET session_replication_role = replica");
	for (const seedNumber of seeds) await seedCreditOverviewUser(client, `user-${seedNumber}`, seedNumber);
	await client.query("ANALYZE");
});
afterAll(async () => {
	await client?.end();
	await closeDatabase();
});

test("explicit purchase, refund and charge columns keep dashboard and comparison output byte-identical", async () => {
	let compared = 0;
	for (const seedNumber of seeds) {
		const userId = `user-${seedNumber}`;
		const view = ownView(userId);
		for (const range of ranges)
			for (const comparisonOnly of [false, true]) {
				const before = snapshot(await loadDashboardRows(legacy, userId, range, comparisonOnly, view));
				const after = snapshot(
					await loadDashboardRows(queryRaw, userId, range, comparisonOnly, view),
				);
				expect(sha(after)).toBe(sha(before));
				expect(after.cards.length).toBeGreaterThan(0);
				compared += 1;
			}
	}
	expect(compared).toBe(seeds.length * ranges.length * 2);
});
