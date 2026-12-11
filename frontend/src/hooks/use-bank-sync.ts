import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { bankSyncApi } from "@/lib/api/bank-sync";
import { isPendingAuthorization } from "@/lib/bank-sync-status";
import { readCountryPreference } from "@/lib/country-preference";
import { useCacheIdentity } from "@/lib/query-cache";
import { showToast, useAuthStore } from "@/stores";

const PENDING_POLL_INTERVAL_MS = 3000;
const PENDING_POLL_LIMIT_MS = 10 * 60 * 1000;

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
			return Date.now() - pollingSince.current < PENDING_POLL_LIMIT_MS
				? PENDING_POLL_INTERVAL_MS
				: false;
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

export function useBankSyncStatus(enabled: boolean) {
	const identity = useCacheIdentity();
	return useQuery({
		enabled: enabled && Boolean(identity),
		queryFn: bankSyncApi.status,
		queryKey: bankSyncKeys.status(identity),
		refetchInterval: query =>
			["QUEUED", "RUNNING"].includes(query.state.data?.run?.status ?? "") ? 1500 : false,
		retry: false,
	});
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
		void client.invalidateQueries({
			predicate: query => !query.queryKey.includes("bank-sync"),
			queryKey: ["identity", identity],
		});
		void client.invalidateQueries({ queryKey: bankSyncKeys.overview(identity) });
		if (!run.errors.length)
			showToast(
				`Sincronização bancária: ${run.imported} registros importados, ${run.pending} pendências.`,
				"positive",
			);
	}, [client, identity, status.data]);
}
