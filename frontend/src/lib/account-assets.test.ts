import { describe, expect, test } from "bun:test";
import {
	assetBalance,
	assetKey,
	assetLabel,
	assetsByCode,
	fiatAccountBalance,
	groupAccountAssets,
	networkName,
	normalizeAccountAssets,
	primaryCurrency,
	replayAccountAssets,
} from "./account-assets";
import type { FinancialAccount } from "./api";
import { calculateFinancialAccountBalances } from "./financial-account";

describe("guest native holdings", () => {
	test("remote POINTS scalar survives normalization without monetary holdings", () => {
		const points = normalizeAccountAssets({
			assets: [],
			balance: 123.5,
			rewardsAccount: { kind: "POINTS" },
			type: "REWARDS",
			yieldCurrency: null,
		});
		expect(points.pointsBalance).toBe(123.5);
		expect(points.assets).toEqual([]);
		const again = normalizeAccountAssets(points);
		expect(again.pointsBalance).toBe(123.5);
	});
	test("crypto reward initial quantity adds one wei credit exactly", () => {
		const account: FinancialAccount = {
			assets: [],
			createdAt: "2026-01-01",
			id: "reward",
			name: null,
			rewardsAccount: {
				assetCode: "ETH",
				conversionAmount: null,
				conversionPoints: null,
				financialAccountId: "reward",
				id: "r",
				initialBalance: "0.000000000000000001",
				kind: "CASHBACK",
			},
			type: "REWARDS",
			updatedAt: "2026-01-01",
			userId: "guest",
			yieldCurrency: null,
		};
		const [result] = calculateFinancialAccountBalances(
			[account],
			[
				{
					amount: "0.000000000000000001",
					currency: "ETH",
					date: "2026-01-02",
					destinationFinancialAccountId: "reward",
				},
			],
			[],
			[],
			new Date("2026-01-03T12:00:00"),
		);
		expect(result?.assets.find(asset => asset.assetCode === "ETH")?.balance).toBe("0.000000000000000002");
	});
	test("swap retains explicit arrival and debits eighteen-place gas separately", () => {
		const assets = replayAccountAssets(
			"wallet",
			[
				{
					amount: "1",
					currency: "BTC",
					destinationAmount: "90000.123456",
					destinationCurrency: "USDC",
					destinationFinancialAccountId: "wallet",
					fees: [{ amount: "0.000000000000000001", assetCode: "ETH", type: "FIXED" }],
					originFinancialAccountId: "wallet",
				},
			],
			[],
			"BRL",
			"2026-01-02",
		);
		expect(assets).toEqual([
			{ assetCode: "BTC", balance: "-1.00000000", networkId: null },
			{ assetCode: "ETH", balance: "-0.000000000000000001", networkId: null },
			{ assetCode: "USDC", balance: "90000.123456", networkId: null },
		]);
	});
	test("retains an eighteen-place crypto unit beside fiat", () => {
		const assets = replayAccountAssets(
			"wallet",
			[
				{
					amount: "0.000000000000000001",
					currency: "ETH",
					date: "2026-01-01",
					destinationFinancialAccountId: "wallet",
				},
				{ amount: 12, currency: "BRL", date: "2026-01-01", destinationFinancialAccountId: "wallet" },
			],
			[],
			"BRL",
			"2026-01-02",
		);
		expect(assets).toEqual([
			{ assetCode: "ETH", balance: "0.000000000000000001", networkId: null },
			{ assetCode: "BRL", balance: "12.00", networkId: null },
		]);
	});
	test("checkpoints apply per asset after same-day movements", () => {
		const assets = replayAccountAssets(
			"wallet",
			[
				{ amount: "1", currency: "ETH", date: "2026-01-01", destinationFinancialAccountId: "wallet" },
				{
					amount: "0.000000000000000001",
					currency: "ETH",
					date: "2026-01-02",
					destinationFinancialAccountId: "wallet",
				},
			],
			[{ assetCode: "ETH", balance: "2", date: "2026-01-01" }],
			"BRL",
			"2026-01-02",
		);
		expect(assets).toEqual([{ assetCode: "ETH", balance: "2.000000000000000001", networkId: null }]);
	});
	test("reads old IDB records without dropping institution benefits", () => {
		const institution = { benefits: [{ kind: "CASHBACK" }], name: "Bank" };
		const account = normalizeAccountAssets({
			balance: 12.5,
			currency: "BRL",
			institution,
			type: "CHECKING",
		});
		expect(account.assets).toEqual([{ assetCode: "BRL", balance: "12.5", networkId: null }]);
		expect(account.institution).toEqual(institution);
		expect("currency" in account).toBe(false);
		expect("balance" in account).toBe(false);
	});
	test("does not reinterpret missing cross-asset destination amount", () => {
		expect(() =>
			replayAccountAssets(
				"wallet",
				[
					{
						amount: "1",
						currency: "ETH",
						destinationCurrency: "BTC",
						destinationFinancialAccountId: "wallet",
					},
				],
				[],
				"BRL",
				"2026-01-02",
			),
		).toThrow();
	});
});

test("explicit null denomination preserves crypto-only holdings without a synthetic fiat asset", () => {
	const account = normalizeAccountAssets({
		assets: [{ assetCode: "ETH", balance: "0.000000000000000001" }],
		type: "CHECKING",
		yieldCurrency: null,
	});
	expect(account.yieldCurrency).toBeNull();
	expect(account.assets).toEqual([{ assetCode: "ETH", balance: "0.000000000000000001", networkId: null }]);
	expect(normalizeAccountAssets({ type: "CHECKING", yieldCurrency: null }).assets).toEqual([]);
});

test("daily totals retain all native assets across wallets without quote conversion", () => {
	expect(
		groupAccountAssets([
			{
				assets: [
					{ assetCode: "BRL", balance: "12.30" },
					{ assetCode: "ETH", balance: "0.000000000000000001" },
				],
			},
			{
				assets: [
					{ assetCode: "ETH", balance: "0.000000000000000001" },
					{ assetCode: "BTC", balance: "0.00000001" },
				],
			},
		]),
	).toEqual([
		{ amount: "12.30", currency: "BRL", networkId: null },
		{ amount: "0.000000000000000002", currency: "ETH", networkId: null },
		{ amount: "0.00000001", currency: "BTC", networkId: null },
	]);
});

test("primary currency is the card currency, rewards asset, chosen default, then the first fiat holding", () => {
	expect(
		primaryCurrency({
			assets: [
				{ assetCode: "BTC", balance: "1" },
				{ assetCode: "USD", balance: "1" },
				{ assetCode: "BRL", balance: "1" },
			],
			yieldCurrency: "JPY",
		}),
	).toBe("JPY");
	expect(
		primaryCurrency({
			assets: [
				{ assetCode: "BTC", balance: "1" },
				{ assetCode: "USD", balance: "1" },
			],
			yieldCurrency: null,
		}),
	).toBe("USD");
	expect(primaryCurrency({ assets: [], creditCard: { currency: "EUR" }, yieldCurrency: "JPY" })).toBe(
		"EUR",
	);
	expect(primaryCurrency({ assets: [], rewardsAccount: { assetCode: "BTC" }, yieldCurrency: "JPY" })).toBe(
		"BTC",
	);
	expect(primaryCurrency({ yieldCurrency: "JPY" })).toBe("JPY");
	expect(primaryCurrency(null)).toBeNull();
});

test("fiat balance reads the primary fiat position", () => {
	expect(
		fiatAccountBalance({
			assets: [
				{ assetCode: "BRL", balance: "10.5" },
				{ assetCode: "USD", balance: "2" },
				{ assetCode: "BTC", balance: "1" },
			],
			yieldCurrency: "BRL",
		}),
	).toBe(10.5);
});

describe("holdings keyed by network", () => {
	test("keys, labels and balances separate the same asset on two networks", () => {
		const networks = [
			{ id: "eth", name: "Ethereum" },
			{ id: "sol", name: "Solana" },
		];
		expect(assetKey("USDC", "eth")).not.toBe(assetKey("USDC", "sol"));
		expect(assetKey("BRL", null)).toBe("BRL");
		expect(assetLabel("USDC", "eth", networks)).toBe("USDC · Ethereum");
		expect(assetLabel("BRL", null, networks)).toBe("BRL");
		expect(networkName(networks, "missing")).toBeNull();
		const assets = [
			{ assetCode: "USDC", balance: "5", networkId: "eth" },
			{ assetCode: "USDC", balance: "7", networkId: "sol" },
		];
		expect(assetBalance(assets, "USDC", "sol")).toBe("7");
		expect(assetBalance(assets, "USDC")).toBe("0");
		expect(groupAccountAssets([{ assets }, { assets: [assets[0]!] }])).toEqual([
			{ amount: "10.000000", currency: "USDC", networkId: "eth" },
			{ amount: "7.000000", currency: "USDC", networkId: "sol" },
		]);
		expect(assetsByCode(assets)).toEqual([{ assetCode: "USDC", balance: "12.000000", networkId: null }]);
	});
	test("replay moves a holding between networks of one account and charges the fee on its network", () => {
		const holdings = replayAccountAssets(
			"wallet",
			[
				{
					amount: "10",
					bookingCurrency: "USDC",
					date: "2026-02-01",
					destinationFinancialAccountId: "wallet",
					destinationNetworkId: "sol",
					fees: [{ amount: "0.5", assetCode: "USDC", networkId: "eth", type: "FIXED" }],
					id: "move",
					originFinancialAccountId: "wallet",
					originNetworkId: "eth",
				},
			],
			[{ assetCode: "USDC", balance: "100", date: "2026-01-01", networkId: "eth" }],
			null,
			"2026-03-01",
		);
		expect(holdings).toContainEqual({ assetCode: "USDC", balance: "89.500000", networkId: "eth" });
		expect(holdings).toContainEqual({ assetCode: "USDC", balance: "10.000000", networkId: "sol" });
	});
	test("a checkpoint corrects only the network it names", () => {
		const holdings = replayAccountAssets(
			"wallet",
			[],
			[
				{ assetCode: "USDC", balance: "3", date: "2026-01-01", networkId: "eth" },
				{ assetCode: "USDC", balance: "9", date: "2026-01-02", networkId: "sol" },
				{ assetCode: "USDC", balance: "4", date: "2026-01-03", networkId: "eth" },
			],
			null,
			"2026-03-01",
		);
		expect(holdings).toEqual([
			{ assetCode: "USDC", balance: "4.000000", networkId: "eth" },
			{ assetCode: "USDC", balance: "9.000000", networkId: "sol" },
		]);
	});
	test("normalization defaults fiat holdings to no network and never invents a crypto default holding", () => {
		const fiat = normalizeAccountAssets({
			assets: [{ assetCode: "BRL", balance: "1" }],
			type: "CHECKING",
			yieldCurrency: "BRL",
		});
		expect(fiat.assets).toEqual([{ assetCode: "BRL", balance: "1", networkId: null }]);
		expect(normalizeAccountAssets({ type: "CRYPTO", yieldCurrency: "BTC" }).assets).toEqual([]);
	});
});
