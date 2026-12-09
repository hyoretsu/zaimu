import { assetSymbol } from "@zaimu/finance/asset-amount";
import { cryptoAsset, cryptoAssets } from "@zaimu/finance/crypto-assets";
import { isCryptoAsset } from "@zaimu/finance/money";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useCurrencyStore } from "@/stores/currency";

export function currencyLabel(code: string) {
	const asset = cryptoAsset(code);
	if (asset) return `${asset.symbol} - ${asset.name}`;
	const names = new Intl.DisplayNames(document.documentElement.lang || "pt-BR", { type: "currency" });
	return `${assetSymbol(code)} - ${isCryptoAsset(code) ? code : (names.of(code) ?? code)}`;
}

/** Assets offered by currency pickers: the user's currencies plus, when allowed, the crypto catalog. */
export function useCurrencyOptions({
	allowCrypto = false,
	assetKind,
	currencies: allowedCurrencies,
}: {
	allowCrypto?: boolean;
	assetKind?: "crypto" | "fiat";
	currencies?: string[];
}) {
	const currencies = useCurrencyStore(state => state.currencies);
	const codes = allowedCurrencies ?? [
		...new Set([
			...currencies,
			...(allowCrypto || assetKind === "crypto" ? cryptoAssets.map(asset => asset.code) : []),
		]),
	];
	const options = codes
		.filter(code =>
			assetKind
				? (assetKind === "crypto") === isCryptoAsset(code)
				: allowCrypto || !isCryptoAsset(code),
		)
		.map(value => ({ keywords: [value], label: currencyLabel(value), value }));
	return options;
}

export function CurrencySelect({
	allowCrypto = false,
	assetKind,
	currencies: allowedCurrencies,
	value,
	onValueChange,
	label = "Moeda",
	disabled = false,
	placeholder,
	required = true,
}: {
	allowCrypto?: boolean;
	/** Restricts the options to one kind: crypto sides of a CRYPTO account, fiat for any other account. */
	assetKind?: "crypto" | "fiat";
	currencies?: string[];
	value: string;
	onValueChange: (value: string) => void;
	label?: string;
	disabled?: boolean;
	placeholder?: string;
	required?: boolean;
}) {
	const options = useCurrencyOptions({ allowCrypto, assetKind, currencies: allowedCurrencies });
	return (
		<CustomSelect
			disabled={disabled}
			label={label}
			onValueChange={onValueChange}
			options={options}
			placeholder={
				placeholder ??
				(allowCrypto || assetKind === "crypto" ? "Ex: BTC - Bitcoin" : "Ex: US$ - Dólar americano")
			}
			required={required}
			searchable
			value={value}
		/>
	);
}
