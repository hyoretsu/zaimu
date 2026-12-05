import "@zaimu/finance/crypto-assets";
import { isCryptoAsset, normalizeCurrency, roundMoney } from "@zaimu/finance/money";
import { withProviderSlot } from "~/modules/financial-history/application/provider-slots";
import { appendGlobalCacheInvalidation } from "~/shared/infra/cache/global-invalidation";
import { queryRaw } from "~/shared/infra/sql";
import {
	createCurrencyExchangeService,
	type CurrencyRates,
	type CurrencyRateStore,
} from "../application/currency-exchange";
import { storedCurrencyFactors } from "../application/stored-currency-factors";

export const currencyRateStore: CurrencyRateStore = {
	async find(date, baseCurrency) {
		const [record] = await queryRaw<{ rates: CurrencyRates }>(
			'SELECT "rates" FROM "CurrencyRateSnapshot" WHERE "date" = $1::date AND "baseCurrency" = $2',
			[date, baseCurrency],
		);
		return record?.rates ?? null;
	},
	async latest(baseCurrency) {
		const [record] = await queryRaw<{ date: string; rates: CurrencyRates }>(
			`SELECT to_char("date",'YYYY-MM-DD') AS "date", "rates" FROM "CurrencyRateSnapshot" WHERE "baseCurrency"=$1 ORDER BY "date" DESC LIMIT 1`,
			[baseCurrency],
		);
		return record ?? null;
	},
	async save(date, baseCurrency, rates) {
		const [record] = await queryRaw<{ fresh: boolean; rates: CurrencyRates }>(
			`INSERT INTO "CurrencyRateSnapshot" ("date", "baseCurrency", "rates") VALUES ($1::date, $2, $3::jsonb)
		ON CONFLICT ("date", "baseCurrency") DO UPDATE SET "baseCurrency" = EXCLUDED."baseCurrency"
		RETURNING "rates", (xmax = 0) AS "fresh"`,
			[date, baseCurrency, JSON.stringify(rates)],
		);
		if (!record) throw new Error("Não foi possível armazenar cotação.");
		// A snapshot that was missing moves "latest", the estimate and any cached "conversion unavailable"
		// result for users of that currency, whom a single request cannot enumerate (any date counts).
		if (record.fresh) await appendGlobalCacheInvalidation(`currency-rate:${baseCurrency}`);
		return record.rates;
	},
};

const exchange = createCurrencyExchangeService(currencyRateStore, fetch, operation =>
	withProviderSlot("currency-api", 6, operation),
);

/** Crypto legs price through Coinbase (permanently cached) in USD; fiat legs use the fiat snapshots. */
export async function ensureCurrencyRates(date: string | Date, fromInput: string, toInput: string) {
	const from = normalizeCurrency(fromInput),
		to = normalizeCurrency(toInput);
	if (from === to) return 1;
	const fromCrypto = isCryptoAsset(from),
		toCrypto = isCryptoAsset(to);
	if (!fromCrypto && !toCrypto) return exchange.ensure(date, from, to);
	// Lazy: asset-exchange depends on this module for its own fiat leg.
	const { getAssetQuote } = await import("./asset-exchange");
	const usdPrice = async (code: string) => Number((await getAssetQuote(date, code, "USD")).price);
	const [fromUsd, toUsd] = await Promise.all([
		fromCrypto ? usdPrice(from) : 1,
		toCrypto ? usdPrice(to) : 1,
	]);
	const fromFiat = fromCrypto ? "USD" : from,
		toFiat = toCrypto ? "USD" : to;
	const fiat = fromFiat === toFiat ? 1 : await exchange.ensure(date, fromFiat, toFiat);
	return (fromUsd * fiat) / toUsd;
}
export const getCurrencyRate = ensureCurrencyRates;
export async function convertCurrencyAmount(amount: number, date: string | Date, from: string, to: string) {
	if (!Number.isFinite(amount)) throw new Error("Valor de conversão inválido.");
	const rate = await ensureCurrencyRates(date, from, to);
	return { amount: roundMoney(amount * rate, normalizeCurrency(to)), rate };
}

export const getLatestCurrencyRate = exchange.latest;

/** One read for all requested date/base pairs; missing snapshots retain the provider path. */
export function getStoredCurrencyFactors(
	requests: readonly { date: string; source: string }[],
	target: string,
) {
	return storedCurrencyFactors(requests, target, keys =>
		queryRaw<{ date: string; baseCurrency: string; rates: CurrencyRates }>(
			`SELECT snapshot."date"::text AS date,snapshot."baseCurrency",snapshot."rates"
         FROM "CurrencyRateSnapshot" snapshot
         JOIN jsonb_to_recordset($1::jsonb) AS requested(date date,"baseCurrency" text)
           ON snapshot."date"=requested.date AND snapshot."baseCurrency"=requested."baseCurrency"`,
			[JSON.stringify(keys)],
		),
	);
}
