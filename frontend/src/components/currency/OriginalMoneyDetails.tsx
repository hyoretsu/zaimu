import { formatAsset } from "@zaimu/finance/asset-amount";

export function OriginalMoneyDetails({
	originalAmount,
	currency,
	bookingCurrency,
}: {
	originalAmount?: number | string | null;
	currency?: string;
	bookingCurrency: string;
}) {
	if (originalAmount == null || !currency) return null;
	if (currency === bookingCurrency) return null;
	const format = (value: number | string, asset = currency) => formatAsset(value, asset);
	return (
		<p className="text-muted-foreground text-right text-xs whitespace-nowrap tabular-nums">
			{format(originalAmount)}
		</p>
	);
}
