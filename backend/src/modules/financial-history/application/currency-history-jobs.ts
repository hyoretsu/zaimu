import { CurrencyProviderError, fetchCurrencySnapshot } from "@zaimu/finance/currency-provider";
import type { EventEnvelope } from "~/shared/application/events";
import { appendGlobalCacheInvalidation } from "~/shared/infra/cache/global-invalidation";
import { queryRaw, withRawTransaction } from "~/shared/infra/sql";
import { completeHistoryUnit, runHistoryUnit } from "./history-collections";
import { withProviderSlot } from "./provider-slots";

export async function handleCurrencyHistoryCommand(event: EventEnvelope) {
	await runHistoryUnit(event, async (unit, assertLease) => {
		let snapshot: Awaited<ReturnType<typeof fetchCurrencySnapshot>> | null;
		try {
			const [stored] = await queryRaw<{ rates: Record<string, number> }>(
				'SELECT "rates" FROM "CurrencyRateSnapshot" WHERE "date"=$1::date AND "baseCurrency"=$2',
				[unit.startDate, unit.series],
			);
			snapshot = stored
				? { baseCurrency: unit.series, date: unit.startDate, rates: stored.rates }
				: await withProviderSlot("currency-api", 6, () =>
						fetchCurrencySnapshot(unit.startDate, unit.series),
					);
		} catch (error) {
			if (!(error instanceof CurrencyProviderError) || !error.unavailable) throw error;
			snapshot = null;
		}
		const state = snapshot ? "COMPLETED" : "NO_DATA";
		await withRawTransaction(async () => {
			await assertLease();
			if (snapshot)
				await queryRaw(
					`INSERT INTO "CurrencyRateSnapshot" ("date","baseCurrency","rates") VALUES ($1::date,$2,$3::jsonb) ON CONFLICT ("date","baseCurrency") DO NOTHING`,
					[snapshot.date, snapshot.baseCurrency, JSON.stringify(snapshot.rates)],
				);
			await completeHistoryUnit(unit.id, state);
			// A dashboard cached while this rate was missing (or estimated from partial coverage) shows
			// "conversion unavailable" or the old estimate. The holders of a currency cannot be listed
			// cheaply, so a durable event retires the cache once this commit is visible; the consumer
			// coalesces the burst of units of one collection.
			await appendGlobalCacheInvalidation(`currency-history:${unit.series}`);
		});
		return state;
	});
}
