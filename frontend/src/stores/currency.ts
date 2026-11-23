import { cryptoAssets } from "@zaimu/finance/crypto-assets";
import { type CurrencyLocation, effectiveCurrency } from "@zaimu/finance/currency-preference";
import { isCryptoAsset } from "@zaimu/finance/money";
import { create } from "zustand";

const withCryptoCatalog = (codes: string[]) =>
	[...new Set([...codes, ...cryptoAssets.map(asset => asset.code)])].sort();
const fiatCurrencies = (codes: string[]) => codes.filter(code => !isCryptoAsset(code));
import { getCurrencyPreferences } from "@/lib/api/generated/api/clients/getCurrencyPreferences";
import { getFinancialHistoryCurrencies } from "@/lib/api/generated/api/clients/getFinancialHistoryCurrencies";
import { patchCurrencyPreferences } from "@/lib/api/generated/api/clients/patchCurrencyPreferences";
import { setActiveCurrency } from "@/lib/currency-context";
import { detectCurrencyLocation } from "@/lib/currency-location";
import { localMeta } from "@/lib/local-meta";
import { getCurrentCacheIdentity } from "@/lib/query-cache";
import { useAuthStore } from "./auth";

const provisionalCurrencies = Intl.supportedValuesOf("currency").filter(
	currency => !currency.startsWith("X") || ["XAF", "XCD", "XCG", "XOF", "XPF"].includes(currency),
);
interface CurrencyState {
	owner: string | null;
	preferredCurrency: string | null;
	location: CurrencyLocation | null;
	currency: string;
	currencies: string[];
	loading: boolean;
	error: string | null;
	refresh: () => Promise<void>;
	refreshLocation: () => Promise<void>;
	setPreference: (currency: string) => Promise<void>;
}
let pending: Promise<void> | undefined;
const resolved = (preferred: string | null, location: CurrencyLocation | null, currencies: string[]) =>
	effectiveCurrency(preferred, location, navigator.languages, fiatCurrencies(currencies));
export const useCurrencyStore = create<CurrencyState>((set, get) => ({
	currencies: withCryptoCatalog(provisionalCurrencies),
	currency: "USD",
	error: null,
	loading: true,
	location: null,
	owner: null,
	preferredCurrency: null,
	refresh: async () => {
		const owner = getCurrentCacheIdentity();
		if (!owner) return;
		if (pending && get().owner === owner) return pending;
		set({
			currency: resolved(null, null, get().currencies),
			error: null,
			loading: true,
			location: null,
			owner,
			preferredCurrency: null,
		});
		const operation = (async () => {
			try {
				const cached = (await localMeta.get("currency-preference", owner)) as
					{ preferredCurrency: string | null } | undefined;
				const catalogPromise = (async () => {
					let currencies =
						((await localMeta.get("currency-catalog", owner)) as string[] | undefined) ??
						get().currencies;
					if (useAuthStore.getState().isGuestMode) return withCryptoCatalog(currencies);
					try {
						const value = await getFinancialHistoryCurrencies({
							...{
								authenticated: false,
								signal: AbortSignal.timeout(10_000),
							},
						}).then(result => result.data);
						if (
							Array.isArray(value) &&
							value.includes("USD") &&
							value.every(code => typeof code === "string" && /^[A-Z0-9]{2,12}$/.test(code))
						) {
							currencies = withCryptoCatalog(value);
							await localMeta.set("currency-catalog", currencies, owner);
						}
					} catch {
						/* Retain cached supported currencies offline. */
					}
					return withCryptoCatalog(currencies);
				})();
				const preferencePromise = (async () => {
					if (!useAuthStore.getState().isAuthenticated) return cached?.preferredCurrency ?? null;
					try {
						const value = await getCurrencyPreferences({}).then(result => result.data);
						await localMeta.set("currency-preference", value, owner);
						return value.preferredCurrency;
					} catch {
						return cached?.preferredCurrency ?? null;
					}
				})();
				const [currencies, storedPreference] = await Promise.all([catalogPromise, preferencePromise]);
				let preferred = storedPreference;
				const location = await detectCurrencyLocation(fiatCurrencies(currencies));
				if (getCurrentCacheIdentity() !== owner) return;
				if (!preferred && location) {
					preferred = location.currency;
					if (useAuthStore.getState().isAuthenticated) {
						const value = await patchCurrencyPreferences({
							body: { preferredCurrency: preferred },
							...{ headers: { "X-Currency-Initialize": "true" } },
						}).then(result => result.data);
						preferred = value.preferredCurrency;
					}
					await localMeta.set("currency-preference", { preferredCurrency: preferred }, owner);
				}
				if (getCurrentCacheIdentity() === owner)
					set({
						currencies,
						currency: resolved(preferred, location, currencies),
						loading: false,
						location,
						preferredCurrency: preferred,
					});
			} catch (error) {
				if (getCurrentCacheIdentity() === owner)
					set({
						error: error instanceof Error ? error.message : "Preferência indisponível",
						loading: false,
					});
			}
		})().finally(() => {
			if (pending === operation) pending = undefined;
		});
		pending = operation;
		return operation;
	},
	refreshLocation: async () => {
		const owner = getCurrentCacheIdentity();
		if (!owner || owner !== get().owner) return;
		const location = await detectCurrencyLocation(fiatCurrencies(get().currencies));
		if (location && getCurrentCacheIdentity() === owner) {
			set({ location });
			if (!get().preferredCurrency) await get().refresh();
		}
	},
	setPreference: async preferredCurrency => {
		const owner = getCurrentCacheIdentity();
		if (!owner || owner !== get().owner) throw new Error("Preferências ainda carregando");
		if (isCryptoAsset(preferredCurrency) || !get().currencies.includes(preferredCurrency))
			throw new Error("Moeda não suportada");
		if (useAuthStore.getState().isAuthenticated)
			await patchCurrencyPreferences({ body: { preferredCurrency } }).then(result => result.data);
		await localMeta.set("currency-preference", { preferredCurrency }, owner);
		if (getCurrentCacheIdentity() === owner)
			set({
				currency: resolved(preferredCurrency, get().location, get().currencies),
				preferredCurrency,
			});
	},
}));

useCurrencyStore.subscribe(state => setActiveCurrency(state.currency));
