import { expect, test } from "bun:test";
import type { Transaction } from "./api";
import { buildStatementCsv } from "./statement-csv";

test("network moves name the origin and destination networks and the fee network", () => {
	const transaction = {
		amount: "10",
		bookingCurrency: "USDC",
		date: "2026-02-01T00:00:00.000Z",
		description: "Bridge",
		destinationFinancialAccountId: "wallet",
		destinationNetworkId: "sol",
		fees: [{ amount: "0.5", assetCode: "USDC", name: "Gas", networkId: "eth", type: "FIXED" }],
		originFinancialAccountId: "wallet",
		originNetworkId: "eth",
		type: "TRANSFER",
	} as unknown as Transaction;
	const csv = buildStatementCsv([transaction], "wallet", [
		{ id: "eth", name: "Ethereum" },
		{ id: "sol", name: "Solana" },
	]);
	const [header, row] = csv.replace("﻿", "").trim().split("\r\n");
	expect(header).toContain("Rede de origem,Rede de destino");
	expect(row).toContain(",Ethereum,Solana,");
	expect(row).toContain("Gas: 0.5 USDC (Ethereum)");
});
