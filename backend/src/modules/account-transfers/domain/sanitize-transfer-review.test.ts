import { expect, test } from "bun:test";
import { sanitizeTransferReview } from "./sanitize-transfer-review";
test("scrubs embedded private links while preserving financial evidence and moved IDs", () => {
	expect(
		sanitizeTransferReview(
			{
				amount: 123,
				debtSplit: { amount: 10, personId: "person" },
				description: "private",
				externalId: "private",
				originFinancialAccountId: "private",
				purchaseId: "moved",
				userId: "sender",
			},
			new Set(["sender", "private"]),
			new Set(["moved"]),
			"sender",
			"recipient",
		),
	).toEqual({
		amount: 123,
		debtSplit: null,
		description: "private",
		externalId: "private",
		originFinancialAccountId: null,
		purchaseId: "moved",
		userId: "recipient",
	});
});
