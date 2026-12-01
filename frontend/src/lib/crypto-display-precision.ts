import { localMeta } from "./localStorage";
import type { CacheIdentity } from "./query-cache";

export const DEFAULT_CRYPTO_DISPLAY_PRECISION = 6;
export const MAX_CRYPTO_DISPLAY_PRECISION = 18;
export const cryptoDisplayPrecisionKey = "crypto-display-precision";

let active = DEFAULT_CRYPTO_DISPLAY_PRECISION;
/** Fraction digits shown for crypto amounts outside transfers; read by the shared formatters. */
export const activeCryptoDisplayPrecision = () => active;
export const setActiveCryptoDisplayPrecision = (value: number) => {
	active = value;
};

export const asCryptoDisplayPrecision = (value: unknown): number =>
	typeof value === "number" &&
	Number.isInteger(value) &&
	value >= 0 &&
	value <= MAX_CRYPTO_DISPLAY_PRECISION
		? value
		: DEFAULT_CRYPTO_DISPLAY_PRECISION;

export async function readCryptoDisplayPrecision(owner: CacheIdentity): Promise<number> {
	return asCryptoDisplayPrecision(await localMeta.get(cryptoDisplayPrecisionKey, owner));
}

export async function saveCryptoDisplayPrecision(owner: CacheIdentity, precision: number): Promise<void> {
	await localMeta.set(cryptoDisplayPrecisionKey, asCryptoDisplayPrecision(precision), owner);
}
