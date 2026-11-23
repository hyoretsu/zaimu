import { cryptoAssets } from "@zaimu/finance/crypto-assets";
import { isCryptoAsset } from "@zaimu/finance/money";
import type { FinancialFee } from "@/lib/api";

export type AssetKind = "crypto" | "fiat";

interface SideAccount {
	assets?: { assetCode: string; networkId?: string | null }[] | null;
	type: string;
}

/** Fields of a transaction draft that depend on the kind of the chosen accounts. */
export interface SidesDraft {
	currency: string;
	destinationCurrency: string;
	destinationNetworkId: string;
	fees: FinancialFee[];
	originNetworkId: string;
	type: string;
}

export const isCryptoAccount = (account?: { type: string } | null) => account?.type === "CRYPTO";

/** Network of the only holding of an asset in an account, so single-holding accounts need no manual choice. */
export function holdingNetwork(account: SideAccount | null | undefined, assetCode: string) {
	const networks = new Set(
		(account?.assets ?? [])
			.filter(asset => asset.assetCode === assetCode && asset.networkId)
			.map(asset => asset.networkId as string),
	);
	return networks.size === 1 ? [...networks][0] : "";
}

function defaultCryptoAsset(account: SideAccount | null | undefined) {
	const held = (account?.assets ?? []).map(asset => asset.assetCode).filter(isCryptoAsset);
	return held.length === 1 ? held[0] : (cryptoAssets[0]?.code ?? "BTC");
}

/**
 * Which sides of a transaction sit on a CRYPTO account and which asset kind each one accepts.
 * Income has no origin; only transfers and income have a destination side.
 */
export function describeSides(
	type: string,
	origin: SideAccount | null | undefined,
	destination: SideAccount | null | undefined,
) {
	const originCrypto = type !== "INCOME" && isCryptoAccount(origin);
	const destinationCrypto = (type === "INCOME" || type === "TRANSFER") && isCryptoAccount(destination);
	const primaryAccount = type === "INCOME" ? destination : origin;
	const primaryCrypto = type === "INCOME" ? destinationCrypto : originCrypto;
	const kind = (account: SideAccount | null | undefined, crypto: boolean): AssetKind | undefined =>
		account ? (crypto ? "crypto" : "fiat") : undefined;
	return {
		assetKind: kind(primaryAccount, primaryCrypto),
		destinationAssetKind: type === "TRANSFER" ? kind(destination, destinationCrypto) : undefined,
		destinationCrypto,
		/** Crypto fees debit the origin; a crypto income has no origin to debit, so it carries no fee. */
		feeAssetKind: (type === "INCOME" && destinationCrypto ? null : kind(origin, originCrypto)) as
			AssetKind | null | undefined,
		originCrypto,
	};
}

/**
 * Derives the draft that is shown and submitted: assets follow the kind of their account, networks exist only on
 * CRYPTO sides (defaulted from the single holding), and fees follow the origin account. Pure: safe to run on every render.
 */
export function normalizeSides<T extends SidesDraft>(
	draft: T,
	origin: SideAccount | null | undefined,
	destination: SideAccount | null | undefined,
	fiatFallback: string,
): T {
	const sides = describeSides(draft.type, origin, destination);
	let currency = draft.currency;
	const primaryAccount = draft.type === "INCOME" ? destination : origin;
	if (sides.assetKind && (sides.assetKind === "crypto") !== isCryptoAsset(currency))
		currency = sides.assetKind === "crypto" ? defaultCryptoAsset(primaryAccount) : fiatFallback;
	let destinationCurrency = draft.destinationCurrency;
	const effectiveDestination = destinationCurrency || currency;
	if (
		sides.destinationAssetKind &&
		(sides.destinationAssetKind === "crypto") !== isCryptoAsset(effectiveDestination)
	)
		destinationCurrency =
			sides.destinationAssetKind === "crypto"
				? defaultCryptoAsset(destination)
				: isCryptoAsset(currency)
					? fiatFallback
					: currency;
	const originNetworkId = sides.originCrypto
		? draft.originNetworkId || holdingNetwork(origin, currency)
		: "";
	const destinationNetworkId = sides.destinationCrypto
		? draft.destinationNetworkId ||
			holdingNetwork(destination, draft.type === "INCOME" ? currency : destinationCurrency || currency)
		: "";
	const fees =
		sides.feeAssetKind === null
			? []
			: draft.fees.map(fee => normalizeFee(fee, sides.originCrypto, origin, currency, originNetworkId));
	return { ...draft, currency, destinationCurrency, destinationNetworkId, fees, originNetworkId };
}

function normalizeFee(
	fee: FinancialFee,
	originCrypto: boolean,
	origin: SideAccount | null | undefined,
	currency: string,
	originNetworkId: string,
): FinancialFee {
	if (!originCrypto) {
		const { networkId: _, ...rest } = fee;
		return fee.assetCode && isCryptoAsset(fee.assetCode) ? { ...rest, assetCode: undefined } : rest;
	}
	const assetCode =
		fee.assetCode && isCryptoAsset(fee.assetCode)
			? fee.assetCode
			: isCryptoAsset(currency)
				? currency
				: defaultCryptoAsset(origin);
	// A fee in the booked asset is folded into the origin debit, so it can only live on the origin network.
	const networkId =
		assetCode === currency ? originNetworkId : fee.networkId || holdingNetwork(origin, assetCode);
	return { ...fee, assetCode, networkId: networkId || undefined };
}

/** Why a draft's sides cannot be saved, or null when they are consistent. */
export function sidesError(
	draft: SidesDraft & { destinationFinancialAccountId: string; originFinancialAccountId: string },
	origin: SideAccount | null | undefined,
	destination: SideAccount | null | undefined,
) {
	const sides = describeSides(draft.type, origin, destination);
	if (sides.originCrypto && !draft.originNetworkId) return "Informe a rede de origem.";
	if (sides.destinationCrypto && !draft.destinationNetworkId) return "Informe a rede de destino.";
	if (draft.fees.some(fee => sides.originCrypto && !fee.networkId)) return "Informe a rede da taxa.";
	if (
		draft.type === "TRANSFER" &&
		draft.originFinancialAccountId &&
		draft.originFinancialAccountId === draft.destinationFinancialAccountId &&
		(draft.destinationCurrency || draft.currency) === draft.currency &&
		draft.originNetworkId === draft.destinationNetworkId
	)
		return "Origem e destino precisam diferir em conta, ativo ou rede.";
	return null;
}

/** Network columns for the payload: absent sides send null so a stale network never reaches the API. */
export function networkPayload(draft: SidesDraft) {
	return {
		destinationNetworkId: draft.destinationNetworkId || null,
		originNetworkId: draft.originNetworkId || null,
	};
}

/** Accounts a fiat-only flow (cards, loans, recurrences, imports, yield) may offer. */
export const excludeCryptoAccounts = <T extends { type: string }>(accounts: T[]) =>
	accounts.filter(account => !isCryptoAccount(account));
