import { formatAsset, unitsToDecimal } from "@zaimu/finance/asset-amount";
import { currencyDigits, currencyLocale, currencyScale, isCryptoAsset } from "@zaimu/finance/money";

/** Display of an amount kept as a decimal string (points are whole numbers). */
export function formatAmount(value: string, assetCode: string, points = false) {
	if (points) return `${Number(value || 0).toLocaleString("pt-BR")} pts`;
	const locale = currencyLocale(assetCode);
	if (isCryptoAsset(assetCode)) return formatAsset(value || "0", assetCode, { locale, trim: false });
	return new Intl.NumberFormat(locale, { currency: assetCode, style: "currency" }).format(
		Number(value || 0),
	);
}

/** Digits typed into a cash-register style field, read as the asset's smallest units. */
export function digitsToAmount(digits: string, assetCode: string, points = false) {
	const clean = digits
		.replace(/\D/g, "")
		.replace(/^0+/, "")
		.slice(0, points ? 12 : 18);
	if (!clean) return "";
	if (points) return clean;
	if (isCryptoAsset(assetCode)) return unitsToDecimal(BigInt(clean), assetCode);
	return (Number(clean) / currencyScale(assetCode)).toFixed(currencyDigits(assetCode));
}

/** Smallest-unit digits of a decimal string, the inverse of `digitsToAmount`. */
export function amountToDigits(value: string, assetCode: string, points = false) {
	if (!value) return "";
	if (points) return value.replace(/\D/g, "");
	const places = currencyDigits(assetCode);
	const [whole = "", fraction = ""] = value.replace("-", "").split(".");
	return `${whole}${fraction.padEnd(places, "0").slice(0, places)}`.replace(/^0+/, "");
}

const ASSET_COLORS: Record<string, string> = {
	BRL: "#22e39a",
	BTC: "#f7931a",
	ETH: "#8b9cf7",
	EUR: "#fbbf24",
	GBP: "#f472b6",
	USD: "#60a5fa",
	USDC: "#2775ca",
	USDT: "#26a17b",
};

/** Accent of an asset badge; unknown assets get a stable hue. */
export function assetColor(code: string) {
	if (ASSET_COLORS[code]) return ASSET_COLORS[code];
	let hash = 0;
	for (const char of code) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return `oklch(0.75 0.15 ${hash % 360})`;
}
