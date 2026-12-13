import { describe, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { everyDomainOperations, realtimeCacheOperations } from "./realtime-operations";

if (!globalThis.window)
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
const { invalidateMutationCache } = await import("./mutation-cache");
const { queryKeys } = await import("./query-cache");
const { configureQueryTags } = await import("./query-tags");

import type { CacheIdentity } from "./query-cache";

describe("realtime transfer and share events", () => {
	test("pending and answered invitations only refresh their list and the notification feed", () => {
		expect(realtimeCacheOperations("accountTransfer", { eventType: "pending" })).toEqual([
			"accountTransfer",
		]);
		expect(realtimeCacheOperations("accountTransfer", { eventType: "declined" })).toEqual([
			"accountTransfer",
		]);
		expect(realtimeCacheOperations("dataShare", { eventType: "pending" })).toEqual(["dataShare"]);
		expect(realtimeCacheOperations("dataShare", { eventType: "created" })).toEqual(["dataShare"]);
	});

	test("accepted transfers and share coverage changes refresh every domain", () => {
		expect(realtimeCacheOperations("accountTransfer", { eventType: "accepted" })).toEqual([
			"accountTransfer",
			...everyDomainOperations,
		]);
		for (const eventType of ["accepted", "revoked", "rules_changed"])
			expect(realtimeCacheOperations("dataShare", { eventType })).toEqual([
				"dataShare",
				...everyDomainOperations,
			]);
	});

	test("nickname writes only refresh the nicknames", () => {
		expect(
			realtimeCacheOperations("dataShare", {
				eventType: "updated",
				payload: { pathname: "/shares/nicknames/account-1" },
			}),
		).toEqual(["accountNickname"]);
	});
});

describe("realtime notification events", () => {
	test("reading a notification refreshes only the feed, not the accounts", () => {
		expect(
			realtimeCacheOperations("financialAccount", {
				eventType: "created",
				payload: { pathname: "/financial-institutions/notifications/n1/read" },
			}),
		).toEqual(["notification"]);
		expect(
			realtimeCacheOperations("financialAccount", {
				payload: { pathname: "/financial-institutions/notifications/read-all" },
			}),
		).toEqual(["notification"]);
	});

	test("debt invitations refresh the counterpart's feed", () => {
		for (const pathname of [
			"/debts/people/p1/invite",
			"/debts/invitations/c1/accept",
			"/debts/invitations/c1/decline",
		])
			expect(realtimeCacheOperations("debt", { payload: { pathname } })).toEqual([
				"debt",
				"notification",
			]);
		expect(realtimeCacheOperations("debt", { payload: { pathname: "/debts/events/e1" } })).toEqual([
			"debt",
		]);
	});

	test("institution and network reviews refresh the author's feed", () => {
		for (const eventType of ["account.institution.reviewed", "account.network.reviewed"])
			expect(realtimeCacheOperations("account", { eventType })).toEqual(["account", "notification"]);
		expect(
			realtimeCacheOperations("account", { eventType: "account.institution.profile.changed" }),
		).toEqual(["account"]);
	});
});

describe("auxiliary realtime operations", () => {
	const settle = () => new Promise(resolve => setTimeout(resolve, 80));

	test("transfer events invalidate transfers and notifications only", async () => {
		const client = new QueryClient();
		const identity: CacheIdentity = "user:realtime";
		const unsubscribe = configureQueryTags(client);
		const transfers = ["identity", identity, "account-transfers"];
		const preview = ["identity", identity, "account-transfers", "t1"];
		const shares = ["identity", identity, "data-shares"];
		const notifications = ["institution-notifications", "realtime"];
		const accounts = queryKeys.accounts.list(identity);
		for (const key of [transfers, preview, shares, accounts]) client.setQueryData(key, []);
		// The feed key has no identity segment; the app tags it with the signed-in identity.
		await client.fetchQuery({
			meta: { cacheIdentity: identity },
			queryFn: () => [],
			queryKey: notifications,
		});
		await invalidateMutationCache(
			client,
			{ currency: "BRL", identity },
			{ cacheOperations: realtimeCacheOperations("accountTransfer", { eventType: "pending" }) },
			() => identity,
		);
		await settle();
		expect(client.getQueryState(transfers)?.isInvalidated).toBe(true);
		expect(client.getQueryState(preview)?.isInvalidated).toBe(true);
		expect(client.getQueryState(notifications)?.isInvalidated).toBe(true);
		expect(client.getQueryState(shares)?.isInvalidated).toBe(false);
		expect(client.getQueryState(accounts)?.isInvalidated).toBe(false);
		unsubscribe();
		client.clear();
	});

	test("share events invalidate shares and notifications; nickname events only nicknames", async () => {
		const client = new QueryClient();
		const identity: CacheIdentity = "user:realtime-share";
		const unsubscribe = configureQueryTags(client);
		const shares = ["identity", identity, "data-shares"];
		const nicknames = ["identity", identity, "account-nicknames"];
		const notifications = ["institution-notifications", "realtime-share"];
		for (const key of [shares, nicknames]) client.setQueryData(key, []);
		await client.fetchQuery({
			meta: { cacheIdentity: identity },
			queryFn: () => [],
			queryKey: notifications,
		});
		await invalidateMutationCache(
			client,
			{ currency: "BRL", identity },
			{
				cacheOperations: realtimeCacheOperations("dataShare", {
					payload: { pathname: "/shares/nicknames/a1" },
				}),
			},
			() => identity,
		);
		await settle();
		expect(client.getQueryState(nicknames)?.isInvalidated).toBe(true);
		expect(client.getQueryState(shares)?.isInvalidated).toBe(false);
		await invalidateMutationCache(
			client,
			{ currency: "BRL", identity },
			{ cacheOperations: realtimeCacheOperations("dataShare", { eventType: "declined" }) },
			() => identity,
		);
		await settle();
		expect(client.getQueryState(shares)?.isInvalidated).toBe(true);
		expect(client.getQueryState(notifications)?.isInvalidated).toBe(true);
		unsubscribe();
		client.clear();
	});
});
