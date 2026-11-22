import { useQuery, useQueryClient } from "@tanstack/react-query";
import { consolidateMoney, type MoneyPosition } from "@/lib/consolidated-money";
import { guestRate, valueAssetPosition } from "@/lib/currency-conversion";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { useCacheIdentity } from "@/lib/query-cache";
import { useCurrencyStore } from "@/stores/currency";

export function PreferredMoneyAmount({
	values,
	date = "latest",
	pending = false,
	error = false,
	debt,
	highlightNegative = false,
	currency: target,
}: {
	values: readonly MoneyPosition[];
	date?: string;
	pending?: boolean;
	error?: boolean;
	/**
	 * "plural" renders the magnitude with a small "Te devem" (positive) / "Você deve" (negative) below;
	 * "absolute" renders the magnitude only, for callers that label the direction themselves.
	 */
	debt?: "absolute" | "plural";
	/** Renders negative totals in red. */
	highlightNegative?: boolean;
	/** Target currency; defaults to the user's preferred display currency. */
	currency?: string;
}) {
	const identity = useCacheIdentity();
	const client = useQueryClient();
	const preferred = useCurrencyStore(state => state.currency);
	const currency = target ?? preferred;
	const ready = useCurrencyStore(state => !state.loading && state.owner === identity);
	const query = useQuery({
		enabled: identity !== null && ready && !pending && !error,
		queryFn: () =>
			consolidateMoney(
				values,
				currency,
				(from, to) =>
					client.fetchQuery({
						queryFn: () => guestRate(date, from, to),
						queryKey: [identity, "display-currency-rate", date, from, to],
						staleTime: 60 * 60 * 1000,
					}),
				(position, target) => valueAssetPosition(position, target, date),
			),
		queryKey: [identity, "consolidated-money", currency, date, values],
	});
	if (!ready || pending)
		return (
			<span
				aria-label="Carregando valor"
				className="bg-foreground/10 inline-block h-6 w-32 max-w-full animate-pulse rounded-xl align-middle"
				role="img"
			/>
		);
	if (error) return <span>Valores indisponíveis</span>;
	if (query.isPending)
		return (
			<span
				aria-label="Carregando valor"
				className="bg-foreground/10 inline-block h-6 w-32 max-w-full animate-pulse rounded-xl align-middle"
				role="img"
			/>
		);
	if (query.isError) return <span>Conversão indisponível</span>;
	const formatter = createCurrencyFormatter(currency);
	if (debt === "absolute") return <span>{formatter.format(Math.abs(query.data))}</span>;
	if (debt === "plural" && query.data !== 0) {
		return (
			<>
				<span className={query.data > 0 ? "text-emerald-900" : "text-rose-900"}>
					{formatter.format(Math.abs(query.data))}
				</span>
				<span className="block text-sm font-normal opacity-70">
					{query.data > 0 ? "Te devem" : "Você deve"}
				</span>
			</>
		);
	}
	return (
		<span className={highlightNegative && query.data < 0 ? "text-red-500" : undefined}>
			{formatter.format(query.data)}
		</span>
	);
}
