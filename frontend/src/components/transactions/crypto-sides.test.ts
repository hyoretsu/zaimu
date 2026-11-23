import { expect, test } from "bun:test";
import type { FinancialFee } from "@/lib/api";
import {
	describeSides,
	excludeCryptoAccounts,
	holdingNetwork,
	normalizeSides,
	sidesError,
} from "./crypto-sides";

const crypto = {
	assets: [{ assetCode: "ETH", balance: "1", networkId: "eth-net" }],
	type: "CRYPTO",
};
const checking = { assets: [{ assetCode: "BRL", balance: "10", networkId: null }], type: "CHECKING" };
const base = {
	currency: "BRL",
	destinationCurrency: "",
	destinationFinancialAccountId: "",
	destinationNetworkId: "",
	fees: [] as FinancialFee[],
	originFinancialAccountId: "",
	originNetworkId: "stale",
	type: "EXPENSE",
};

test("a fiat account clears the network and forces a fiat asset", () => {
	const result = normalizeSides({ ...base, currency: "ETH" }, checking, undefined, "BRL");
	expect(result.currency).toBe("BRL");
	expect(result.originNetworkId).toBe("");
});

test("a crypto account forces a crypto asset and defaults the network from its single holding", () => {
	const result = normalizeSides({ ...base, originNetworkId: "" }, crypto, undefined, "BRL");
	expect(result.currency).toBe("ETH");
	expect(result.originNetworkId).toBe("eth-net");
});

test("fees follow the origin account: crypto fees carry a network, fiat fees never do", () => {
	const fee = { amount: 1, assetCode: "ETH", name: "Taxa", networkId: "x", type: "FIXED" as const };
	const fiat = normalizeSides({ ...base, fees: [fee] }, checking, undefined, "BRL");
	expect(fiat.fees[0]).not.toHaveProperty("networkId");
	expect(fiat.fees[0].assetCode).toBeUndefined();
	const onChain = normalizeSides(
		{
			...base,
			fees: [{ ...fee, assetCode: undefined, networkId: undefined }] as FinancialFee[],
			originNetworkId: "",
		},
		crypto,
		undefined,
		"BRL",
	);
	expect(onChain.fees[0].assetCode).toBe("ETH");
	expect(onChain.fees[0].networkId).toBe("eth-net");
});

test("a crypto income carries no fee", () => {
	const draft = { ...base, fees: [{ amount: 1, name: "Taxa", type: "FIXED" as const }], type: "INCOME" };
	expect(normalizeSides(draft, undefined, crypto, "BRL").fees).toEqual([]);
	expect(describeSides("INCOME", undefined, crypto).feeAssetKind).toBeNull();
});

test("a bridge inside one crypto account needs a different network or asset", () => {
	const draft = normalizeSides(
		{
			...base,
			destinationFinancialAccountId: "a",
			originFinancialAccountId: "a",
			originNetworkId: "eth-net",
			type: "TRANSFER",
		},
		crypto,
		crypto,
		"BRL",
	);
	expect(sidesError(draft, crypto, crypto)).toContain("diferir");
	const bridged = { ...draft, destinationNetworkId: "sol-net" };
	expect(sidesError(bridged, crypto, crypto)).toBeNull();
});

test("helpers", () => {
	expect(holdingNetwork(crypto, "ETH")).toBe("eth-net");
	expect(holdingNetwork(crypto, "BTC")).toBe("");
	expect(excludeCryptoAccounts([crypto, checking])).toEqual([checking]);
});
