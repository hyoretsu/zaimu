import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createRootRoute, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { CurrencyLifecycle } from "@/components/currency/CurrencyLifecycle";
import { DesktopUpdateBanner } from "@/components/desktop";
import { ImportJobsHost } from "@/components/import-jobs";
import { AppShell } from "@/components/layout";
import { useBankSyncAutoSync } from "@/hooks/use-bank-sync";
import { useFormKeys } from "@/hooks/use-form-keys";
import { useScrollKeys } from "@/hooks/use-scroll-keys";
import { getCurrentCacheIdentity, invalidateCacheOperation, useCacheIdentity } from "@/lib/query-cache";
import { connectRealtimeInvalidation } from "@/lib/realtime";
import { cachedTaxCatalog, fetchTaxCatalog } from "@/lib/tax-catalog";
import { toast } from "@/lib/toast";
import { useAuthStore, useThemeStore } from "@/stores";
import { useCryptoDisplayPrecisionStore } from "@/stores/crypto-display-precision";
import { AppStartupGate } from "./components/AppStartupGate";
import { PublicCapableRouteSkeleton } from "./components/PublicCapableRouteSkeleton";
import { YieldCalendarLifecycle } from "./components/YieldCalendarLifecycle";

function RootComponent() {
	useBankSyncAutoSync();
	useFormKeys();
	useScrollKeys();
	const pathname = useLocation().pathname;
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	// Amounts are formatted during render, so a precision change remounts the shell to refresh every one.
	const cryptoPrecision = useCryptoDisplayPrecisionStore(state => state.precision);
	const previousIdentity = useRef(identity);
	useEffect(() => {
		if (!identity?.startsWith("user:")) return;
		return connectRealtimeInvalidation(queryClient, identity, getCurrentCacheIdentity);
	}, [identity, queryClient]);
	const initializeTheme = useThemeStore(state => state.initializeTheme);
	const {
		initialize,
		isAuthenticated,
		isGuestMode,
		isInitialized,
		isRateLimited,
		isSessionUnavailable,
		isLoading,
	} = useAuthStore();
	const isPublicRoute =
		pathname.startsWith("/auth") ||
		pathname === "/delete-account" ||
		pathname === "/privacy" ||
		pathname === "/terms";
	const isPublicCapableRoute = pathname === "/tools" || pathname.startsWith("/tools/");
	const hasSession = isAuthenticated || isGuestMode;
	const isPublicVariant = isPublicRoute || (isPublicCapableRoute && !hasSession);

	useQuery({
		enabled: isInitialized && !isPublicVariant,
		initialData: cachedTaxCatalog,
		queryFn: fetchTaxCatalog,
		queryKey: ["tax-definitions"],
		retry: false,
		staleTime: 60000,
	});
	const localDatabase = useQuery({
		enabled: isInitialized && isGuestMode && !isAuthenticated,
		// Guest storage is only needed in guest mode; keep it out of the startup bundle.
		queryFn: () => import("@/lib/localStorage").then(module => module.initLocalDb()),
		queryKey: ["local-database"],
		retry: false,
	});

	useEffect(() => {
		initializeTheme();
		void initialize();
	}, [initialize, initializeTheme]);

	useEffect(() => {
		if (!localDatabase.isSuccess || !identity || !isGuestMode || isAuthenticated) return;
		let active = true;
		const materialize = async () => {
			try {
				const [{ materializeLocalCreditBooks }, { materializeLocalRecurrences }] = await Promise.all([
					import("@/lib/localStorage"),
					import("@/lib/recurrence-service"),
				]);
				const recurringChanged = await materializeLocalRecurrences(identity);
				if (active && recurringChanged)
					await invalidateCacheOperation(queryClient, identity, "recurring");
				const changed = await materializeLocalCreditBooks(identity);
				if (active && changed) await invalidateCacheOperation(queryClient, identity, "statement");
			} catch (error) {
				if (active)
					toast.error(
						error instanceof Error
							? error.message
							: "Não foi possível atualizar parcelas locais.",
					);
			}
		};
		void materialize();
		const timer = setInterval(() => void materialize(), 60000);
		const onVisible = () => {
			if (document.visibilityState === "visible") void materialize();
		};
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			active = false;
			clearInterval(timer);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [identity, isAuthenticated, isGuestMode, localDatabase.isSuccess, queryClient]);

	useEffect(() => {
		if (
			!isInitialized ||
			isPublicRoute ||
			isPublicCapableRoute ||
			isSessionUnavailable ||
			isRateLimited ||
			isAuthenticated ||
			isGuestMode
		)
			return;
		const requestedTransfer =
			pathname.replace(/\/$/, "") === ""
				? new URLSearchParams(window.location.search).get("transfer")
				: null;
		void navigate({ search: requestedTransfer ? { transfer: requestedTransfer } : {}, to: "/auth" });
	}, [
		isAuthenticated,
		isGuestMode,
		isInitialized,
		isPublicCapableRoute,
		isPublicRoute,
		isRateLimited,
		isSessionUnavailable,
		navigate,
	]);

	useEffect(() => {
		if (isRateLimited)
			toast.error("Não foi possível validar a sessão agora. Tente novamente em instantes.");
	}, [isRateLimited]);

	useEffect(() => {
		const previous = previousIdentity.current;
		previousIdentity.current = identity;
		if (!previous || previous === identity) return;
		void queryClient.cancelQueries({ queryKey: ["identity", previous] }).then(() => {
			// An account still signed in on this device keeps its cache for when the user switches back.
			const stillSignedIn = useAuthStore
				.getState()
				.accounts.some(account => `user:${account.user.id}` === previous);
			if (!stillSignedIn) queryClient.removeQueries({ queryKey: ["identity", previous] });
		});
	}, [identity, queryClient]);

	if (isPublicCapableRoute && !isInitialized) return <PublicCapableRouteSkeleton />;
	if (isPublicVariant) return <Outlet />;
	// ImportJobsHost lives inside the router so its dialogs join the dialog stack and open above routed ones.
	return (
		<>
			<AppStartupGate
				isAuthenticated={isAuthenticated}
				isGuestMode={isGuestMode}
				isInitialized={isInitialized}
				localDatabase={localDatabase}
				session={{ pending: isLoading, retry: initialize, unavailable: isSessionUnavailable }}
			>
				<CurrencyLifecycle />
				<DesktopUpdateBanner />
				<YieldCalendarLifecycle>
					<AppShell key={`${identity}:${cryptoPrecision}`}>
						<Outlet />
					</AppShell>
				</YieldCalendarLifecycle>
			</AppStartupGate>
			<ImportJobsHost />
		</>
	);
}

export const Route = createRootRoute({ component: RootComponent });
