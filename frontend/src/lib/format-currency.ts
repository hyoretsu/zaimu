import { formatAsset } from "@zaimu/finance/asset-amount";
import { currencyLocale, isCryptoAsset } from "@zaimu/finance/money";
import { activeCryptoDisplayPrecision } from "./crypto-display-precision";

export interface FormatOptions {
	/** Show crypto with all its known precision (transfers) instead of the display preference. */
	exact?: boolean;
}

/** `formatAsset` with the user's crypto display precision applied unless `exact`. */
export function formatAssetAmount(
	amount: string | number,
	asset: string,
	{ exact, ...options }: FormatOptions & Parameters<typeof formatAsset>[2] = {},
) {
	return formatAsset(amount, asset, {
		...options,
		maxFractionDigits: exact ? undefined : activeCryptoDisplayPrecision(),
	});
}

export function createCurrencyFormatter(
	currency: string,
	locales: string | readonly string[] = currencyLocale(currency),
	{ exact }: FormatOptions = {},
) {
	if (isCryptoAsset(currency))
		return {
			format: (value: number | string) =>
				formatAssetAmount(value, currency, { exact, locale: locales }),
		};
	const formatter = new Intl.NumberFormat(locales, { currency, style: "currency" });
	return {
		format(value: number) {
			const parts = formatter.formatToParts(value);
			return parts
				.map((part, index) => {
					if (
						part.type === "literal" &&
						/^\s+$/.test(part.value) &&
						(parts[index - 1]?.type === "currency" || parts[index + 1]?.type === "currency")
					)
						return "";
					if (part.type !== "currency") return part.value;
					const numberFollows = parts.slice(index + 1).some(next => next.type === "integer");
					return numberFollows ? `${part.value}\u00a0` : `\u00a0${part.value}`;
				})
				.join("");
		},
	};
}
