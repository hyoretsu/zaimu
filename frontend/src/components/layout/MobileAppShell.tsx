import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { Activity, type ComponentType, lazy, Suspense, useEffect, useState } from "react";
import { AiAssistantButton } from "@/components/ai/AiAssistantButton";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { useCacheIdentity } from "@/lib/query-cache";
import { useAuthStore } from "@/stores";
import { AccountMenu } from "./AccountMenu";
import {
	createMobileTabRoutes,
	type MobileScreenPath,
	mobileTabCacheDomains,
	type MobileTabId,
	mobileTabIds,
	resolveMobileRoute,
	updateMobileTabRoute,
} from "./mobile-tabs";
import { MobileNavigation } from "./MobileNavigation";
import { RouteLoader } from "./RouteLoader";
import { ShellBackdrop, shellFont } from "./ShellBackdrop";
import { userFirstName, userInitials } from "./user-display";

const AdminPage = lazy(() =>
	import("@/routes/admin/components/AdminPage").then(module => ({ default: module.AdminPage })),
);
const InstitutionsPage = lazy(() =>
	import("@/routes/admin/institutions/components/InstitutionsPage").then(module => ({
		default: module.InstitutionsPage,
	})),
);
const NetworksPage = lazy(() =>
	import("@/routes/admin/networks/components/NetworksPage").then(module => ({
		default: module.NetworksPage,
	})),
);
const HistoryPage = lazy(() =>
	import("@/routes/admin/history/components/HistoryPage").then(module => ({ default: module.HistoryPage })),
);
const TaxesPage = lazy(() =>
	import("@/routes/admin/taxes/components/TaxesPage").then(module => ({ default: module.TaxesPage })),
);
const UsersPage = lazy(() =>
	import("@/routes/admin/users/components/UsersPage").then(module => ({ default: module.UsersPage })),
);
const AccountsPage = lazy(() =>
	import("@/routes/accounts/components/AccountsPage").then(module => ({ default: module.AccountsPage })),
);
const CreditCardsPage = lazy(() =>
	import("@/routes/credit-cards/components/CreditCardsPage").then(module => ({
		default: module.CreditCardsPage,
	})),
);
const DebtsPage = lazy(() =>
	import("@/routes/debts/components/DebtsPage").then(module => ({ default: module.DebtsPage })),
);
const DashboardPage = lazy(() =>
	import("@/routes/components/DashboardPage").then(module => ({ default: module.DashboardPage })),
);
const EmpréstimosPage = lazy(() =>
	import("@/routes/loans/components/EmpréstimosPage").then(module => ({ default: module.EmpréstimosPage })),
);
const MorePage = lazy(() =>
	import("@/routes/more/components/MorePage").then(module => ({ default: module.MorePage })),
);
const RecurringPage = lazy(() =>
	import("@/routes/recurring/components/RecurringPage").then(module => ({ default: module.RecurringPage })),
);
const BudgetPage = lazy(() =>
	import("@/routes/budget/components/BudgetPage").then(module => ({ default: module.BudgetPage })),
);
const AjustesPage = lazy(() =>
	import("@/routes/settings/components/AjustesPage").then(module => ({ default: module.AjustesPage })),
);
const BankSyncPage = lazy(() =>
	import("@/routes/settings/bank-sync/components/BankSyncPage").then(module => ({
		default: module.BankSyncPage,
	})),
);
const SharingPage = lazy(() =>
	import("@/routes/settings/sharing/components/SharingPage").then(module => ({
		default: module.SharingPage,
	})),
);
const TransactionsPage = lazy(() =>
	import("@/routes/transactions/components/TransactionsPage").then(module => ({
		default: module.TransactionsPage,
	})),
);
const ToolsPage = lazy(() =>
	import("@/routes/tools/components/ToolsPage").then(module => ({ default: module.ToolsPage })),
);
const LoanComparisonPage = lazy(() =>
	import("@/routes/tools/components/LoanComparisonPage").then(module => ({
		default: module.LoanComparisonPage,
	})),
);

const mobileAvatarStyle = {
	alignItems: "center",
	background: "oklch(0.55 0.21 285)",
	border: "1px solid rgba(255,255,255,.18)",
	borderRadius: 14,
	color: "#fff",
	display: "flex",
	flexShrink: 0,
	fontSize: 14,
	fontWeight: 700,
	height: 44,
	justifyContent: "center",
	padding: 0,
	width: 44,
} as const;

const screenByPath = {
	"/": DashboardPage,
	"/accounts": AccountsPage,
	"/admin": AdminPage,
	"/admin/history": HistoryPage,
	"/admin/institutions": InstitutionsPage,
	"/admin/networks": NetworksPage,
	"/admin/taxes": TaxesPage,
	"/admin/users": UsersPage,
	"/budget": BudgetPage,
	"/credit-cards": CreditCardsPage,
	"/debts": DebtsPage,
	"/loans": EmpréstimosPage,
	"/more": MorePage,
	"/recurring": RecurringPage,
	"/settings": AjustesPage,
	"/settings/bank-sync": BankSyncPage,
	"/settings/sharing": SharingPage,
	"/tools": ToolsPage,
	"/tools/loan-comparison": LoanComparisonPage,
	"/transactions": TransactionsPage,
} satisfies Record<MobileScreenPath, ComponentType>;

export function MobileAppShell() {
	const { pathname, search } = useLocation();
	const [searchByPath, setSearchByPath] = useState<Record<string, Record<string, unknown>>>(() => ({
		[pathname]: search,
	}));
	useEffect(() => {
		setSearchByPath(previous =>
			previous[pathname] === search ? previous : { ...previous, [pathname]: search },
		);
	}, [pathname, search]);
	const queryClient = useQueryClient();
	const { isGuestMode, user } = useAuthStore();
	const identity = useCacheIdentity();
	const currentRoute = resolveMobileRoute(pathname) ?? {
		screenPath: "/" as const,
		tabId: "overview" as const,
	};
	const [tabRoutes, setTabRoutes] = useState(() => createMobileTabRoutes(pathname));
	const [visitedTabs, setVisitedTabs] = useState<Set<(typeof mobileTabIds)[number]>>(
		() => new Set([currentRoute.tabId]),
	);
	const [refreshVersions, setRefreshVersions] = useState<Record<MobileTabId, number>>({
		accounts: 0,
		creditCards: 0,
		more: 0,
		overview: 0,
		transactions: 0,
	});
	const renderedRoutes = updateMobileTabRoute(tabRoutes, pathname);

	const refreshTab = (tabId: MobileTabId, staysOnScreen: boolean) => {
		if (identity) {
			const domains: readonly unknown[] = mobileTabCacheDomains[tabId];
			queryClient.removeQueries({
				predicate: ({ queryKey }) => domains.includes(queryKey[2]),
				queryKey: ["identity", identity],
			});
		}
		if (staysOnScreen) {
			setRefreshVersions(versions => ({ ...versions, [tabId]: versions[tabId] + 1 }));
		}
	};

	useEffect(() => {
		setTabRoutes(routes => updateMobileTabRoute(routes, pathname));
		setVisitedTabs(tabs => {
			if (tabs.has(currentRoute.tabId)) return tabs;
			return new Set([...tabs, currentRoute.tabId]);
		});
	}, [currentRoute.tabId, pathname]);

	return (
		<div
			className="dark relative h-dvh overflow-clip"
			style={{ background: "#050507", color: "#f4f4f8", fontFamily: shellFont }}
		>
			<ShellBackdrop />
			{mobileTabIds.map(tabId => {
				if (!(visitedTabs.has(tabId) || tabId === currentRoute.tabId)) return null;
				const screenPath = renderedRoutes[tabId];
				const Screen = screenByPath[screenPath];
				return (
					<Activity
						key={tabId}
						mode={tabId === currentRoute.tabId ? "visible" : "hidden"}
						name={`mobile-tab-${tabId}`}
					>
						<ScrollArea
							className="mobile-tab-scroll-area h-dvh w-full max-w-full min-w-0"
							key={`${screenPath}:${refreshVersions[tabId]}`}
						>
							<main className="relative z-[1] min-h-dvh w-full max-w-full min-w-0 pb-[110px]">
								{tabId === "overview" && screenPath === "/" && (
									<div
										style={{
											alignItems: "center",
											animation: "zIn .6s cubic-bezier(.22,.8,.3,1) both",
											display: "flex",
											gap: 12,
											padding: "calc(env(safe-area-inset-top) + 58px) 14px 0",
										}}
									>
										<img
											alt=""
											src="/zaimu-icon.svg"
											style={{ borderRadius: 11, height: 38, width: 38 }}
										/>
										<div style={{ flex: 1, minWidth: 0 }}>
											<p
												style={{
													color: "oklch(0.76 0.17 285)",
													fontSize: 11,
													fontWeight: 700,
													letterSpacing: ".12em",
													margin: 0,
													textTransform: "uppercase",
												}}
											>
												{isGuestMode ? "Olá" : `Olá, ${userFirstName(user?.name)}`}
											</p>
											<p
												style={{
													color: "#f4f4f8",
													fontSize: 20,
													fontWeight: 700,
													letterSpacing: "-0.02em",
													margin: 0,
												}}
											>
												Visão geral
											</p>
										</div>
										<NotificationCenter className="size-11 shrink-0 rounded-[14px] border-white/10 bg-white/5 p-0 text-[#e4e4ee] backdrop-blur-lg hover:bg-white/10 hover:text-[#e4e4ee]" />
										{isGuestMode || !user ? (
											<div style={mobileAvatarStyle}>CV</div>
										) : (
											<AccountMenu
												align="end"
												side="bottom"
												trigger={
													<button
														aria-label="Trocar de conta"
														style={{ ...mobileAvatarStyle, cursor: "pointer" }}
														type="button"
													>
														{userInitials(user.name)}
													</button>
												}
											/>
										)}
									</div>
								)}
								<Suspense fallback={<RouteLoader pathname={screenPath} />}>
									<Screen />
								</Suspense>
							</main>
						</ScrollArea>
					</Activity>
				);
			})}
			{!(currentRoute.tabId === "overview" && currentRoute.screenPath === "/") && (
				<>
					<AiAssistantButton className="fixed top-[calc(env(safe-area-inset-top)+0.5rem)] right-14 z-30 rounded-[14px] border-white/10 bg-[rgba(20,20,28,.62)] text-[#e4e4ee] backdrop-blur-xl hover:bg-white/10 hover:text-[#e4e4ee]" />
					<NotificationCenter className="fixed top-[calc(env(safe-area-inset-top)+0.5rem)] right-3 z-30 rounded-[14px] border-white/10 bg-[rgba(20,20,28,.62)] text-[#e4e4ee] backdrop-blur-xl hover:bg-white/10 hover:text-[#e4e4ee]" />
				</>
			)}
			<MobileNavigation
				activeTab={currentRoute.tabId}
				onReselect={refreshTab}
				routes={renderedRoutes}
				searchByPath={searchByPath}
			/>
		</div>
	);
}
