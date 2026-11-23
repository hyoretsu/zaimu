import { decimalToUnits, unitsToDecimal } from "@zaimu/finance/asset-amount";
import { isCryptoAsset } from "@zaimu/finance/money";

export interface AccountAsset {
	assetCode: string;
	balance: string;
	/** Network of a crypto holding (CRYPTO accounts); null for fiat. */
	networkId?: string | null;
}

/** Identity of a holding: the same asset on two networks is two positions. */
export function assetKey(assetCode: string, networkId?: string | null) {
	return networkId ? `${assetCode}@${networkId}` : assetCode;
}

/** Minimal catalog row needed to name a network. */
export interface NetworkName {
	id: string;
	name: string;
}

export function networkName(networks: readonly NetworkName[] | null | undefined, networkId?: string | null) {
	if (!networkId) return null;
	return networks?.find(network => network.id === networkId)?.name ?? null;
}

/** "USDC · Ethereum" for crypto on a known network; the bare asset code otherwise. */
export function assetLabel(
	assetCode: string,
	networkId: string | null | undefined,
	networks: readonly NetworkName[] | null | undefined,
) {
	const name = networkName(networks, networkId);
	return name ? `${assetCode} · ${name}` : assetCode;
}

/** Old single-currency guest records are read without rewriting their institutional metadata. */
export function normalizeAccountAssets<
	T extends {
		type: string;
		yieldCurrency?: string | null;
		assets?: AccountAsset[];
		currency?: string | null;
		balance?: number | null;
	},
>(account: T) {
	const { currency, balance, ...rest } = account;
	const yieldCurrency = account.yieldCurrency !== undefined ? account.yieldCurrency : (currency ?? "BRL");
	const points =
		account.type === "REWARDS" &&
		"rewardsAccount" in account &&
		(account.rewardsAccount as { kind?: string } | null)?.kind === "POINTS";
	return {
		...rest,
		yieldCurrency,
		...(points && balance != null ? { pointsBalance: balance } : {}),
		assets:
			account.type === "CREDIT_CARD" || points
				? []
				: (account.assets?.map(asset => ({ ...asset, networkId: asset.networkId ?? null })) ??
					(yieldCurrency && !isCryptoAsset(yieldCurrency)
						? [{ assetCode: yieldCurrency, balance: String(balance ?? 0), networkId: null }]
						: [])),
	};
}

export function groupAccountAssets(accounts: { assets: AccountAsset[] }[]) {
	const totals = new Map<string, { assetCode: string; networkId: string | null; units: bigint }>();
	for (const account of accounts)
		for (const asset of account.assets) {
			const networkId = asset.networkId ?? null;
			const key = assetKey(asset.assetCode, networkId);
			const current = totals.get(key);
			totals.set(key, {
				assetCode: asset.assetCode,
				networkId,
				units: (current?.units ?? 0n) + decimalToUnits(asset.balance, asset.assetCode),
			});
		}
	return [...totals.values()].map(({ assetCode, networkId, units }) => ({
		amount: unitsToDecimal(units, assetCode),
		currency: assetCode,
		networkId,
	}));
}

/** Collapses networks: one position per asset code, for consumers that value an asset regardless of its network. */
export function assetsByCode(assets: readonly AccountAsset[]): AccountAsset[] {
	return groupAccountAssets([{ assets: [...assets] }]).reduce<AccountAsset[]>((merged, position) => {
		const current = merged.find(item => item.assetCode === position.currency);
		if (!current)
			return [...merged, { assetCode: position.currency, balance: position.amount, networkId: null }];
		current.balance = unitsToDecimal(
			decimalToUnits(current.balance, position.currency) +
				decimalToUnits(position.amount, position.currency),
			position.currency,
		);
		return merged;
	}, []);
}

export function assetBalance(assets: AccountAsset[], assetCode: string, networkId: string | null = null) {
	return (
		assets.find(asset => asset.assetCode === assetCode && (asset.networkId ?? null) === networkId)
			?.balance ?? "0"
	);
}

/** Default/display currency of an account: card currency, rewards asset, the chosen default, then the first fiat holding. */
export function primaryCurrency(
	account:
		| {
				assets?: AccountAsset[] | null;
				creditCard?: { currency?: string | null } | null;
				rewardsAccount?: { assetCode?: string | null } | null;
				yieldCurrency?: string | null;
		  }
		| null
		| undefined,
): string | null {
	if (!account) return null;
	return (
		account.creditCard?.currency ??
		account.rewardsAccount?.assetCode ??
		account.yieldCurrency ??
		account.assets?.find(asset => !isCryptoAsset(asset.assetCode))?.assetCode ??
		null
	);
}

/** Fiat holdings are the only positions that enter the yield/tax engine. */
export function fiatAssets<T extends AccountAsset>(assets: T[] | null | undefined) {
	return (assets ?? []).filter(asset => !isCryptoAsset(asset.assetCode));
}

/** Only fiat may enter the existing yield/tax engine. */
export function fiatAccountBalance(account: { assets: AccountAsset[]; yieldCurrency: string | null }) {
	// Single-currency consumers (loan planner, debit checks) read the primary fiat position.
	const code = primaryCurrency(account);
	if (!code || isCryptoAsset(code)) return 0;
	return Number(assetBalance(account.assets, code));
}

interface AssetMovement {
	id?: string;
	date?: string | Date;
	amount: number | string;
	bookingCurrency?: string | null;
	currency?: string | null;
	destinationAmount?: number | string | null;
	destinationCurrency?: string | null;
	fees?: { amount: number | string; assetCode?: string; networkId?: string | null; type: string }[];
	originFinancialAccountId?: string | null;
	destinationFinancialAccountId?: string | null;
	originNetworkId?: string | null;
	destinationNetworkId?: string | null;
}

/** Replay native holdings with scaled integers; cross-asset sides never share an amount. */
export function replayAccountAssets(
	accountId: string,
	transactions: AssetMovement[],
	adjustments: {
		assetCode?: string;
		currency?: string;
		balance: string | number;
		date: string;
		networkId?: string | null;
	}[],
	fallbackCurrency: string | null,
	today: string,
): AccountAsset[] {
	const balances = new Map<string, { assetCode: string; networkId: string | null; units: bigint }>();
	const events: {
		date: string;
		id: string;
		assetCode: string;
		networkId: string | null;
		amount: string;
		checkpoint: boolean;
	}[] = [];
	const textAmount = (value: string | number, code: string) => {
		if (isCryptoAsset(code) && typeof value !== "string")
			throw new Error("Quantidade crypto exige decimal exato");
		return String(value);
	};
	for (const movement of transactions) {
		const date =
			typeof movement.date === "string"
				? movement.date.slice(0, 10)
				: movement.date
					? `${movement.date.getFullYear()}-${String(movement.date.getMonth() + 1).padStart(2, "0")}-${String(movement.date.getDate()).padStart(2, "0")}`
					: today;
		const originCode = movement.bookingCurrency ?? movement.currency ?? fallbackCurrency;
		if (!originCode) {
			if (
				movement.originFinancialAccountId === accountId ||
				movement.destinationFinancialAccountId === accountId
			)
				throw new Error("Informe o ativo da transação");
			continue;
		}
		if (movement.originFinancialAccountId === accountId)
			events.push({
				amount: `-${textAmount(movement.amount, originCode)}`,
				assetCode: originCode,
				checkpoint: false,
				date,
				id: movement.id ?? "",
				networkId: movement.originNetworkId ?? null,
			});
		if (movement.originFinancialAccountId === accountId) {
			for (const fee of movement.fees ?? []) {
				const code: string = fee.assetCode ?? originCode;
				// Legacy fiat fees are already included in the booked debit.
				if (!isCryptoAsset(originCode) && (!fee.assetCode || code === originCode)) continue;
				let units: bigint;
				if (fee.type === "PERCENTAGE") {
					if (code !== originCode) throw new Error("Taxa percentual exige o ativo de origem");
					const text = String(fee.amount);
					if (!/^\d+(?:\.\d+)?$/.test(text)) throw new Error("Taxa inválida");
					const [whole, fraction = ""] = text.split(".");
					const divisor = 100n * 10n ** BigInt(fraction.length);
					const numerator =
						decimalToUnits(textAmount(movement.amount, code), code) * BigInt(whole + fraction);
					units = (numerator + divisor / 2n) / divisor;
				} else units = decimalToUnits(textAmount(fee.amount, code), code);
				if (units < 0n) throw new Error("Taxa inválida");
				events.push({
					amount: unitsToDecimal(-units, code),
					assetCode: code,
					checkpoint: false,
					date,
					id: movement.id ?? "",
					networkId:
						fee.networkId ?? (code === originCode ? (movement.originNetworkId ?? null) : null),
				});
			}
		}
		if (movement.destinationFinancialAccountId === accountId) {
			const code = movement.destinationCurrency ?? originCode;
			if (code !== originCode && movement.destinationAmount == null)
				throw new Error("Informe o valor de destino na moeda do ativo");
			events.push({
				amount: textAmount(movement.destinationAmount ?? movement.amount, code),
				assetCode: code,
				checkpoint: false,
				date,
				id: movement.id ?? "",
				networkId: movement.destinationNetworkId ?? null,
			});
		}
	}
	for (const adjustment of adjustments) {
		const code = adjustment.assetCode ?? adjustment.currency ?? fallbackCurrency;
		if (!code) throw new Error("Informe o ativo do ajuste");
		events.push({
			amount: textAmount(adjustment.balance, code),
			assetCode: code,
			checkpoint: true,
			date: adjustment.date.slice(0, 10),
			id: "",
			networkId: adjustment.networkId ?? null,
		});
	}
	for (const event of events.sort(
		(a, b) =>
			a.date.localeCompare(b.date) ||
			Number(a.checkpoint) - Number(b.checkpoint) ||
			a.id.localeCompare(b.id),
	)) {
		if (event.date > today) continue;
		const amount = decimalToUnits(event.amount, event.assetCode);
		const key = assetKey(event.assetCode, event.networkId);
		balances.set(key, {
			assetCode: event.assetCode,
			networkId: event.networkId,
			units: event.checkpoint ? amount : (balances.get(key)?.units ?? 0n) + amount,
		});
	}
	return [...balances.values()].map(({ assetCode, networkId, units }) => ({
		assetCode,
		balance: unitsToDecimal(units, assetCode),
		networkId,
	}));
}
