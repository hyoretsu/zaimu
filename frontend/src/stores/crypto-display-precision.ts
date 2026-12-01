import { create } from "zustand";
import {
	DEFAULT_CRYPTO_DISPLAY_PRECISION,
	readCryptoDisplayPrecision,
	saveCryptoDisplayPrecision,
	setActiveCryptoDisplayPrecision,
} from "@/lib/crypto-display-precision";
import { getCurrentCacheIdentity } from "@/lib/query-cache";

interface CryptoDisplayPrecisionState {
	owner: string | null;
	precision: number;
	load: () => Promise<void>;
	setPrecision: (precision: number) => Promise<void>;
}

export const useCryptoDisplayPrecisionStore = create<CryptoDisplayPrecisionState>((set, get) => ({
	load: async () => {
		const owner = getCurrentCacheIdentity();
		if (!owner) return;
		const precision = await readCryptoDisplayPrecision(owner);
		if (getCurrentCacheIdentity() === owner) set({ owner, precision });
	},
	owner: null,
	precision: DEFAULT_CRYPTO_DISPLAY_PRECISION,
	setPrecision: async precision => {
		const owner = getCurrentCacheIdentity();
		if (!owner || owner !== get().owner) throw new Error("Preferências ainda carregando");
		await saveCryptoDisplayPrecision(owner, precision);
		if (getCurrentCacheIdentity() === owner) set({ precision });
	},
}));

useCryptoDisplayPrecisionStore.subscribe(state => setActiveCryptoDisplayPrecision(state.precision));
