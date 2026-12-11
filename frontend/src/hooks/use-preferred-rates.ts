import { useQueries } from "@tanstack/react-query";
import { guestRate } from "@/lib/currency-conversion";
import { useCacheIdentity } from "@/lib/query-cache";
import { useCurrencyStore } from "@/stores/currency";

/** Rate from each given currency to the user's default currency; a currency is absent until its rate loads. */
export function usePreferredRates(currencies: readonly string[]) {
	const identity = useCacheIdentity();
	const preferred = useCurrencyStore(state => state.currency);
	const ready = useCurrencyStore(state => !state.loading && state.owner === identity);
	const distinct = [...new Set(currencies)].filter(currency => currency !== preferred);
	const results = useQueries({
		queries: distinct.map(from => ({
			enabled: identity !== null && ready,
			queryFn: () => guestRate("latest", from, preferred),
			queryKey: [identity, "display-currency-rate", "latest", from, preferred],
			staleTime: 60 * 60 * 1000,
		})),
	});
	const rates = new Map<string, number>([[preferred, 1]]);
	distinct.forEach((from, index) => {
		const rate = results[index]?.data;
		if (rate !== undefined) rates.set(from, rate);
	});
	return rates;
}
