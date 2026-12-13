import { describe, expect, it } from "bun:test";

if (!globalThis.window)
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
const { shareActionChangesViews, upsertDataShare } = await import("./use-data-shares");

import type { DataShare } from "@/lib/api/data-shares";

const share = (id: string, status: DataShare["status"], createdAt: string): DataShare => ({
	createdAt,
	id,
	ownerEmail: "o@x",
	ownerId: "owner",
	ownerName: "O",
	recipientColor: null,
	recipientEmail: "r@x",
	recipientId: "recipient",
	recipientName: "R",
	respondedAt: null,
	revokedAt: null,
	rules: [],
	status,
});

describe("data share cache", () => {
	it("keeps the server order and drops declined invitations", () => {
		const rows = [
			share("p", "PENDING", "2026-12-03"),
			share("a1", "ACCEPTED", "2026-12-02"),
			share("r", "REVOKED", "2026-12-01"),
		];
		expect(upsertDataShare(rows, share("p", "ACCEPTED", "2026-12-03")).map(row => row.id)).toEqual([
			"p",
			"a1",
			"r",
		]);
		expect(upsertDataShare(rows, share("a1", "REVOKED", "2026-12-02")).map(row => row.id)).toEqual([
			"p",
			"a1",
			"r",
		]);
		expect(upsertDataShare(rows, share("p", "DECLINED", "2026-12-03")).map(row => row.id)).toEqual([
			"a1",
			"r",
		]);
		expect(upsertDataShare(rows, share("n", "PENDING", "2026-12-04")).map(row => row.id)).toEqual([
			"n",
			"p",
			"a1",
			"r",
		]);
	});

	it("refreshes views only when the recipient accepts or ends a share", () => {
		const accepted = share("s", "ACCEPTED", "2026-12-01");
		expect(shareActionChangesViews("accept", accepted, "recipient")).toBe(true);
		expect(shareActionChangesViews("revoke", accepted, "recipient")).toBe(true);
		expect(shareActionChangesViews("revoke", accepted, "owner")).toBe(false);
		expect(shareActionChangesViews("replaceRules", accepted, "owner")).toBe(false);
		expect(shareActionChangesViews("color", accepted, "recipient")).toBe(false);
		expect(shareActionChangesViews("create", accepted, "owner")).toBe(false);
	});
});
