import { describe, expect, it } from "bun:test";
import { QueryClient } from "@tanstack/react-query";

if (!globalThis.window)
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
const { applyBankSyncPush, bankSyncKeys, pendingAuthorizationPushed, runPollInterval } =
	await import("./use-bank-sync");
const { queryKeys } = await import("@/lib/query-cache");

import type { BankSyncOverview, BankSyncRun, BankSyncStatus } from "@/lib/api/bank-sync";
import type { CacheIdentity } from "@/lib/query-cache";

const identity: CacheIdentity = "user:owner";
const getIdentity = () => identity;
const run = (status: string, imported = 0): BankSyncRun => ({
	errors: [],
	finishedAt: null,
	id: "run",
	imported,
	linked: 0,
	pending: 0,
	processed: imported,
	startedAt: "2026-12-01T00:00:00.000Z",
	status,
});
const status = (current: BankSyncRun): BankSyncStatus => ({ reviews: [], run: current });
/** Lets the coalesced refetch of `invalidateMutationCache` (50 ms) run. */
const settle = () => new Promise(resolve => setTimeout(resolve, 80));

function seeded() {
	const client = new QueryClient({ defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } } });
	const keys = {
		accounts: queryKeys.accounts.list(identity),
		loans: queryKeys.loans.all(identity),
		pendingCard: queryKeys.creditCardImports.pending(identity),
		pendingTransactions: queryKeys.transactionImports.pending(identity),
		statements: queryKeys.creditCardStatements.list(identity, "card"),
		transactions: [...queryKeys.transactions.all(identity), "list"],
	};
	for (const key of Object.values(keys)) client.setQueryData(key, []);
	return { client, keys };
}
const invalidated = (client: QueryClient, key: readonly unknown[]) =>
	client.getQueryState(key)?.isInvalidated ?? false;

describe("bank sync realtime", () => {
	it("writes pushed progress into the cached status without refetching it", () => {
		const { client } = seeded();
		client.setQueryData(bankSyncKeys.status(identity), status(run("QUEUED")));
		applyBankSyncPush(
			client,
			identity,
			{
				aggregateId: "run",
				aggregateType: "bankSyncRun",
				eventType: "progress",
				payload: { run: run("RUNNING", 3) },
			},
			new Set(),
			getIdentity,
		);
		expect(client.getQueryData<BankSyncStatus>(bankSyncKeys.status(identity))?.run).toMatchObject({
			imported: 3,
			status: "RUNNING",
		});
		expect(invalidated(client, bankSyncKeys.status(identity))).toBe(false);
	});

	it("on finish stores the status, refetches only what the run touched and marks the rest stale", async () => {
		const { client, keys } = seeded();
		const settled = new Set<string>();
		const finished = status({ ...run("COMPLETED", 1), finishedAt: "2026-12-01T00:01:00.000Z" });
		applyBankSyncPush(
			client,
			identity,
			{
				aggregateId: "run",
				aggregateType: "bankSyncRun",
				eventType: "finished",
				payload: { scoped: false, status: finished, touched: ["reviews"] },
			},
			settled,
			getIdentity,
		);
		await settle();
		expect(client.getQueryData(bankSyncKeys.status(identity))).toEqual(finished);
		expect(settled.has("run")).toBe(true);
		// Pending reviews were written; the ledger only becomes stale; unrelated domains stay fresh.
		expect(invalidated(client, keys.pendingTransactions)).toBe(true);
		expect(invalidated(client, keys.pendingCard)).toBe(true);
		expect(invalidated(client, keys.transactions)).toBe(true);
		expect(invalidated(client, keys.loans)).toBe(false);
	});

	it("a finished run that changed nothing leaves every domain fresh", async () => {
		const { client, keys } = seeded();
		applyBankSyncPush(
			client,
			identity,
			{
				aggregateId: "run",
				aggregateType: "bankSyncRun",
				eventType: "finished",
				payload: { scoped: true, status: status(run("COMPLETED")), touched: [] },
			},
			new Set(),
			getIdentity,
		);
		await settle();
		for (const key of Object.values(keys)) expect(invalidated(client, key)).toBe(false);
	});

	it("a run already refreshed by the polling fallback is not refreshed again", async () => {
		const { client, keys } = seeded();
		applyBankSyncPush(
			client,
			identity,
			{
				aggregateId: "run",
				aggregateType: "bankSyncRun",
				eventType: "finished",
				payload: { touched: ["ledger"] },
			},
			new Set(["run"]),
			getIdentity,
		);
		await settle();
		expect(invalidated(client, keys.transactions)).toBe(false);
	});

	it("polls slowly only while pushes arrive", () => {
		expect(runPollInterval(run("RUNNING"), true)).toBe(20_000);
		expect(runPollInterval(run("RUNNING"), false)).toBe(1500);
		expect(runPollInterval(run("COMPLETED"), false)).toBe(false);
		const overview = {
			connections: [{ provider: "POLP", status: "AWAITING_AUTHORIZATION" }],
			providers: [{ id: "POLP", webhooks: true }],
		} as unknown as BankSyncOverview;
		expect(pendingAuthorizationPushed(overview, true)).toBe(true);
		expect(pendingAuthorizationPushed(overview, false)).toBe(false);
		expect(
			pendingAuthorizationPushed(
				{ ...overview, providers: [{ ...overview.providers[0], webhooks: false }] },
				true,
			),
		).toBe(false);
	});
});
