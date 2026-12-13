import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
	bankSyncApi,
	type BankSyncOverview,
	type BankSyncRun,
	type BankSyncStatus,
} from "@/lib/api/bank-sync";
import { isPendingAuthorization } from "@/lib/bank-sync-status";
import { readCountryPreference } from "@/lib/country-preference";
import { activeCurrency } from "@/lib/currency-context";
import {
	type CacheMutationMeta,
	invalidateMutationCache,
	markMutationCacheStale,
} from "@/lib/mutation-cache";
import { type CacheIdentity, getCurrentCacheIdentity, queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { type BankSyncRealtimeEvent, isRealtimeConnected, onBankSyncEvent } from "@/lib/realtime";
import { refreshQueries } from "@/lib/refresh-queries";
import { showToast, useAuthStore } from "@/stores";

const PENDING_POLL_INTERVAL_MS = 3000;
const PENDING_POLL_LIMIT_MS = 10 * 60 * 1000;
const RUN_POLL_INTERVAL_MS = 1500;
// Safety net only while the realtime stream is up: run progress and webhook connection changes are pushed.
const PUSHED_POLL_INTERVAL_MS = 20_000;

export const bankSyncKeys = {
	countries: ["bank-sync", "countries"] as const,
	institutions: (identity: string | null, provider: string) =>
		["identity", identity, "bank-sync", "institutions", provider] as const,
	overview: (identity: string | null) => ["identity", identity, "bank-sync", "overview"] as const,
	remoteTransactions: (identity: string | null, connectionId: string, accountId: string) =>
		["identity", identity, "bank-sync", "transactions", connectionId, accountId] as const,
	status: (identity: string | null) => ["identity", identity, "bank-sync", "status"] as const,
};

export function useBankSyncOverview({ watchPending = false }: { watchPending?: boolean } = {}) {
	const identity = useCacheIdentity();
	const authenticated = useAuthStore(s => s.isAuthenticated);
	const pollingSince = useRef<number | null>(null);
	return useQuery({
		enabled: authenticated && Boolean(identity),
		queryFn: bankSyncApi.overview,
		queryKey: bankSyncKeys.overview(identity),
		refetchInterval: query => {
			const pending = query.state.data?.connections.some(c => isPendingAuthorization(c.status));
			if (!watchPending || !pending) {
				pollingSince.current = null;
				return false;
			}
			pollingSince.current ??= Date.now();
			if (Date.now() - pollingSince.current >= PENDING_POLL_LIMIT_MS) return false;
			return pendingAuthorizationPushed(query.state.data!, isRealtimeConnected())
				? PUSHED_POLL_INTERVAL_MS
				: PENDING_POLL_INTERVAL_MS;
		},
		retry: false,
	});
}

/**
 * Bank sync exists per country (Polp/Open Finance only serves Brazil today): the entry point is shown only when
 * the user's country has a configured provider. Works for guests, since the country list is public.
 */
export function useBankSyncCountryAvailable() {
	const userId = useAuthStore(state => state.user?.id ?? state.guestId);
	const country = useQuery({ queryFn: readCountryPreference, queryKey: ["country-preference", userId] });
	const countries = useQuery({
		queryFn: bankSyncApi.countries,
		queryKey: bankSyncKeys.countries,
		retry: false,
		staleTime: 10 * 60 * 1000,
	});
	return {
		available: Boolean(country.data && countries.data?.includes(country.data)),
		isPending: country.isPending || countries.isPending,
	};
}

export function useBankSyncInstitutions(provider: string | null) {
	const identity = useCacheIdentity();
	return useQuery({
		enabled: Boolean(provider) && Boolean(identity),
		queryFn: () => bankSyncApi.institutions(provider!),
		queryKey: bankSyncKeys.institutions(identity, provider ?? ""),
		retry: false,
		staleTime: 5 * 60 * 1000,
	});
}

export function useRemoteAccountTransactions(connectionId: string, accountId: string, enabled: boolean) {
	const identity = useCacheIdentity();
	return useQuery({
		enabled: enabled && Boolean(identity),
		queryFn: () => bankSyncApi.remoteTransactions(connectionId, accountId),
		queryKey: bankSyncKeys.remoteTransactions(identity, connectionId, accountId),
		retry: false,
		staleTime: 2 * 60 * 1000,
	});
}

/** Every pending connection's provider pushes its authorization result while the stream is up. */
export function pendingAuthorizationPushed(overview: BankSyncOverview, connected: boolean) {
	if (!connected) return false;
	const pushing = new Set(overview.providers.filter(p => p.webhooks).map(p => p.id));
	return overview.connections
		.filter(connection => isPendingAuthorization(connection.status))
		.every(connection => pushing.has(connection.provider));
}

const isActiveRun = (run?: { status: string } | null) => ["QUEUED", "RUNNING"].includes(run?.status ?? "");

export const runPollInterval = (run: BankSyncRun | null | undefined, connected: boolean) =>
	isActiveRun(run) ? (connected ? PUSHED_POLL_INTERVAL_MS : RUN_POLL_INTERVAL_MS) : false;

export function useBankSyncStatus(enabled: boolean) {
	const identity = useCacheIdentity();
	return useQuery({
		enabled: enabled && Boolean(identity),
		queryFn: bankSyncApi.status,
		queryKey: bankSyncKeys.status(identity),
		refetchInterval: query => runPollInterval(query.state.data?.run, isRealtimeConnected()),
		retry: false,
	});
}

type SyncTouch = "card" | "ledger" | "reviews";
/** Everything a run may write (see backend `sync.ts`): what a finished run did not touch is only marked stale. */
const syncOperations = ["transaction", "statement", "transactionImport"] as const satisfies NonNullable<
	CacheMutationMeta["cacheOperations"]
>;
const touchedOperations: Record<SyncTouch, NonNullable<CacheMutationMeta["cacheOperations"]>> = {
	card: ["statement"],
	ledger: ["transaction"],
	reviews: [],
};

/**
 * Refreshes what a finished run changed. `touched` comes with the run's push; `null` means the finish was seen by
 * polling, so everything a run may write is refetched. Domains outside the run's writes are never touched.
 */
export async function refreshAfterBankSync(
	client: QueryClient,
	identity: CacheIdentity,
	touched: readonly SyncTouch[] | null,
	getIdentity: () => CacheIdentity | null = getCurrentCacheIdentity,
) {
	const start = { currency: activeCurrency(), identity };
	const refreshPending = () =>
		Promise.all(
			[
				queryKeys.transactionImports.pending(identity),
				queryKeys.creditCardImports.pending(identity),
			].map(queryKey => refreshQueries(client, { queryKey, refetchType: "active" })),
		);
	if (touched === null) {
		await Promise.all([
			invalidateMutationCache(client, start, { cacheOperations: syncOperations }, getIdentity),
			refreshPending(),
		]);
		return;
	}
	if (!touched.length) return;
	await markMutationCacheStale(client, start, { cacheOperations: syncOperations }, getIdentity);
	const cacheOperations = [...new Set(touched.flatMap(kind => touchedOperations[kind] ?? []))];
	await Promise.all([
		invalidateMutationCache(client, start, { cacheOperations }, getIdentity),
		touched.includes("reviews") ? refreshPending() : undefined,
	]);
}

interface RunFinishedPayload {
	scoped?: boolean;
	/** Only the run's owner gets it: the status `GET /bank-sync/sync` would return now. */
	status?: BankSyncStatus;
	touched?: SyncTouch[];
}

/**
 * Applies one bank sync push to the cache. Returns the id of a finished run whose changes it refreshed, so the
 * polling fallback does not refresh them again.
 */
export function applyBankSyncPush(
	client: QueryClient,
	identity: CacheIdentity,
	event: BankSyncRealtimeEvent | undefined,
	settledRuns: Set<string>,
	getIdentity: () => CacheIdentity | null = getCurrentCacheIdentity,
) {
	const statusKey = bankSyncKeys.status(identity);
	const overviewKey = bankSyncKeys.overview(identity);
	if (!event) {
		// Pushes sent while the stream was down are lost: re-read what may be waiting on them.
		void client.invalidateQueries({ queryKey: statusKey });
		void client.invalidateQueries({ queryKey: overviewKey });
		return;
	}
	if (event.aggregateType === "bankSyncConnection") {
		void client.invalidateQueries({ queryKey: overviewKey });
		return;
	}
	if (event.aggregateType !== "bankSyncRun" || !event.aggregateId) return;
	if (event.eventType === "progress") {
		const run = (event.payload as { run?: BankSyncRun } | undefined)?.run;
		if (run) client.setQueryData<BankSyncStatus>(statusKey, old => (old ? { ...old, run } : old));
		return;
	}
	if (event.eventType !== "finished") return;
	const payload = (event.payload ?? {}) as RunFinishedPayload;
	const fresh = !settledRuns.has(event.aggregateId);
	settledRuns.add(event.aggregateId);
	if (payload.status) client.setQueryData<BankSyncStatus>(statusKey, payload.status);
	if (!fresh) return;
	// Unscoped runs refresh each connection's status and account list first.
	if (payload.status && !payload.scoped) void client.invalidateQueries({ queryKey: overviewKey });
	void refreshAfterBankSync(client, identity, payload.touched ?? null, getIdentity).catch(() => undefined);
}

export function useBankSyncAutoSync() {
	const identity = useCacheIdentity();
	const overview = useBankSyncOverview();
	const enabled =
		overview.data?.providers.some(provider => provider.available) === true &&
		overview.data.connections.some(connection => connection.bindings.length > 0);
	const status = useBankSyncStatus(enabled);
	const client = useQueryClient();
	const observedRun = useRef<string | null>(null);
	// Finished runs whose changes were already refreshed, by their push or by the polling fallback.
	const settledRuns = useRef(new Set<string>());

	useEffect(() => {
		if (!identity) return;
		return onBankSyncEvent(event => applyBankSyncPush(client, identity, event, settledRuns.current));
	}, [client, identity]);

	useEffect(() => {
		if (!enabled || !identity) return;
		let active = true;
		let searching = false;
		const search = async () => {
			if (searching) return;
			searching = true;
			try {
				const result = await bankSyncApi.sync();
				if (active && result.runId) observedRun.current = result.runId;
				if (active) await client.invalidateQueries({ queryKey: bankSyncKeys.status(identity) });
			} catch {
				// Background sync failures stay in the bank sync screen instead of interrupting the user.
			} finally {
				searching = false;
			}
		};
		const onVisible = () => {
			if (document.visibilityState === "visible") void search();
		};
		void search();
		window.addEventListener("focus", onVisible);
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			active = false;
			window.removeEventListener("focus", onVisible);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [client, enabled, identity]);
	useEffect(() => {
		const run = status.data?.run;
		if (!run || !identity) return;
		if (["QUEUED", "RUNNING"].includes(run.status)) {
			observedRun.current = run.id;
			return;
		}
		if (observedRun.current !== run.id) return;
		observedRun.current = null;
		// Seen by polling before (or without) its push: refetch what any run may have written.
		if (!settledRuns.current.has(run.id)) {
			settledRuns.current.add(run.id);
			void client.invalidateQueries({ queryKey: bankSyncKeys.overview(identity) });
			void refreshAfterBankSync(client, identity, null).catch(() => undefined);
		}
		if (!run.errors.length && run.imported > 0)
			showToast(
				run.imported === 1 ? "1 registro importado." : `${run.imported} registros importados.`,
				"positive",
			);
	}, [client, identity, status.data]);
}
