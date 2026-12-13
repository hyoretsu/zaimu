import { describe, expect, it } from "bun:test";
import { QueryClient } from "@tanstack/react-query";

if (!globalThis.window)
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
const { applyAccountTransfer, accountTransferPreviewKey, accountTransfersKey } =
	await import("./use-account-transfers");

import type { OwnershipTransfer, OwnershipTransferPreview } from "@/lib/api/account-transfers";

const transfer = (id: string, status: OwnershipTransfer["status"]): OwnershipTransfer => ({
	createdAt: "2026-12-01T00:00:00Z",
	id,
	recipientId: "recipient",
	recipientName: "R",
	respondedAt: null,
	senderId: "sender",
	senderName: "S",
	status,
	summary: { accounts: [] },
});

describe("account transfer cache", () => {
	it("replaces the answered transfer in the list and the open preview", () => {
		const client = new QueryClient();
		const identity = "user:recipient" as const;
		client.setQueryData(accountTransfersKey(identity), [
			transfer("a", "PENDING"),
			transfer("b", "ACCEPTED"),
		]);
		client.setQueryData(accountTransferPreviewKey(identity, "a"), {
			transfer: transfer("a", "PENDING"),
		} as OwnershipTransferPreview);
		applyAccountTransfer(client, identity, transfer("a", "DECLINED"));
		expect(
			client.getQueryData<OwnershipTransfer[]>(accountTransfersKey(identity))?.map(row => row.status),
		).toEqual(["DECLINED", "ACCEPTED"]);
		expect(
			client.getQueryData<OwnershipTransferPreview>(accountTransferPreviewKey(identity, "a"))?.transfer
				.status,
		).toBe("DECLINED");
	});

	it("prepends a created transfer and leaves unloaded caches empty", () => {
		const client = new QueryClient();
		const identity = "user:sender" as const;
		applyAccountTransfer(client, identity, transfer("x", "PENDING"));
		expect(client.getQueryData(accountTransfersKey(identity))).toBeUndefined();
		client.setQueryData(accountTransfersKey(identity), [transfer("b", "ACCEPTED")]);
		applyAccountTransfer(client, identity, transfer("c", "PENDING"));
		expect(
			client.getQueryData<OwnershipTransfer[]>(accountTransfersKey(identity))?.map(row => row.id),
		).toEqual(["c", "b"]);
	});
});
