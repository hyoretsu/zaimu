import { describe, expect, test } from "bun:test";
import { parsePolpWebhook, POLP_WEBHOOK_EVENTS } from "./PolpWebhookPayload";

const window =
	"fromCreatedAt=2026-07-17T13:00:00.000000&toCreatedAt=2026-07-17T13:00:05.000000&fromUpdatedAt=2026-07-17T13:00:00.000000&toUpdatedAt=2026-07-17T13:00:05.000000";
const id = "bb0e8400-e29b-41d4-a716-446655440006";

describe("parsePolpWebhook", () => {
	test("covers every documented Celcoin event", () => {
		expect(POLP_WEBHOOK_EVENTS).toHaveLength(18);
		expect(new Set(POLP_WEBHOOK_EVENTS).size).toBe(18);
	});
	test("accepts the documented examples", () => {
		const examples: unknown[] = [
			{ event: "consents", resource: "consents", resource_id: id },
			{ event: "accounts", query_parameters: window, resource: "consents", resource_id: id },
			{
				event: "accounts.transactions",
				query_parameters: window,
				resource: "accounts",
				resource_id: id,
			},
			{ event: "bills", query_parameters: window, resource: "credit-cards", resource_id: id },
			{
				event: "credit_cards.transactions",
				query_parameters: window,
				resource: "credit-cards",
				resource_id: id,
			},
			{ event: "loans", query_parameters: window, resource: "consents", resource_id: id },
			{ event: "funds.transactions", query_parameters: window, resource: "funds", resource_id: id },
		];
		for (const example of examples)
			expect(parsePolpWebhook(JSON.stringify(example)) as unknown).toEqual(example);
	});
	test("rejects undocumented events, mismatched resources and non-JSON bodies", () => {
		expect(
			parsePolpWebhook(
				JSON.stringify({ event: "transactions.created", resource: "x", resource_id: id }),
			),
		).toBeNull();
		expect(
			parsePolpWebhook(JSON.stringify({ event: "bills", resource: "consents", resource_id: id })),
		).toBeNull();
		expect(parsePolpWebhook(JSON.stringify({ event: "accounts", resource: "consents" }))).toBeNull();
		expect(
			parsePolpWebhook(
				JSON.stringify({
					event: "accounts",
					query_parameters: {},
					resource: "consents",
					resource_id: id,
				}),
			),
		).toBeNull();
		expect(parsePolpWebhook("not json")).toBeNull();
	});
});
