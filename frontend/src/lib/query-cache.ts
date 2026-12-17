import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { type AuthState, useAuthStore } from "@/stores/auth";
import { activeCurrency } from "./currency-context";
import { refreshQueries } from "./refresh-queries";
import { getChosenViewScope, useOverviewViewScope } from "./view-scope";

export type CacheIdentity = `guest:${string}` | `user:${string}`;

export function getCacheIdentity(
	state: Pick<AuthState, "guestId" | "isAuthenticated" | "isGuestMode" | "user">,
): CacheIdentity | null {
	if (state.isAuthenticated && state.user) return `user:${state.user.id}`;
	if (state.isGuestMode) return `guest:${state.guestId}`;
	return null;
}

export function getCurrentCacheIdentity(): CacheIdentity | null {
	return getCacheIdentity(useAuthStore.getState());
}

export function useCacheIdentity(): CacheIdentity | null {
	// Scoped query keys embed the chosen view, so every keyed component re-renders when it changes.
	useOverviewViewScope();
	return useAuthStore(getCacheIdentity);
}

const domainKey = (identity: CacheIdentity, domain: string) => ["identity", identity, domain] as const;
/** Leaf keys of reads that follow the chosen view; `all` stays scope-free so it invalidates every view. */
const scopedKey = (identity: CacheIdentity, domain: string) =>
	[...domainKey(identity, domain), getChosenViewScope()] as const;

export const queryKeys = {
	accounts: {
		all: (identity: CacheIdentity) => domainKey(identity, "accounts"),
		list: (identity: CacheIdentity) => [...domainKey(identity, "accounts"), "list"] as const,
	},
	accountYieldHolidays: {
		all: (identity: CacheIdentity) => domainKey(identity, "account-yield-holidays"),
	},
	accountYields: {
		all: (identity: CacheIdentity) => domainKey(identity, "account-yields"),
		list: (identity: CacheIdentity, accountId: string) =>
			[...domainKey(identity, "account-yields"), "list", accountId] as const,
	},
	balanceAdjustments: { all: (identity: CacheIdentity) => domainKey(identity, "balance-adjustments") },
	budgets: {
		all: (identity: CacheIdentity) => domainKey(identity, "budgets"),
		list: (identity: CacheIdentity) => [...scopedKey(identity, "budgets"), "list"] as const,
		summary: (identity: CacheIdentity, month: string) =>
			[...scopedKey(identity, "budgets"), "summary", activeCurrency(), month] as const,
	},
	creditCardImports: {
		all: (identity: CacheIdentity) => domainKey(identity, "credit-card-imports"),
		detail: (identity: CacheIdentity, importId: string | null) =>
			[...domainKey(identity, "credit-card-imports"), "detail", importId] as const,
		pending: (identity: CacheIdentity) =>
			[...domainKey(identity, "credit-card-imports"), "pending"] as const,
	},
	creditCardStatements: {
		all: (identity: CacheIdentity) => domainKey(identity, "credit-card-statements"),
		detail: (identity: CacheIdentity, cardId: string, statementId: string) =>
			[...domainKey(identity, "credit-card-statements"), "detail", cardId, statementId] as const,
		list: (identity: CacheIdentity, cardId: string, filters: { isPaid?: boolean } = {}) =>
			[...domainKey(identity, "credit-card-statements"), "list", cardId, filters] as const,
		payable: (identity: CacheIdentity, currentStatementId?: string) =>
			[
				...domainKey(identity, "credit-card-statements"),
				"payable",
				currentStatementId ?? null,
			] as const,
	},
	creditCards: {
		all: (identity: CacheIdentity) => domainKey(identity, "credit-cards"),
		book: (identity: CacheIdentity, cardId: string) =>
			[...domainKey(identity, "credit-cards"), "book", cardId] as const,
		list: (identity: CacheIdentity) => [...domainKey(identity, "credit-cards"), "list"] as const,
		refundReviews: (identity: CacheIdentity, cardId: string) =>
			[...domainKey(identity, "credit-cards"), "refund-reviews", cardId] as const,
	},
	dashboard: {
		all: (identity: CacheIdentity) => domainKey(identity, "dashboard"),
		comparison: (identity: CacheIdentity, parameters: unknown) =>
			[...scopedKey(identity, "dashboard"), "comparison", activeCurrency(), parameters] as const,
		detail: (identity: CacheIdentity, parameters: unknown) =>
			[...scopedKey(identity, "dashboard"), "detail", activeCurrency(), parameters] as const,
	},
	debts: {
		all: (identity: CacheIdentity) => domainKey(identity, "debts"),
		events: (identity: CacheIdentity, personId: string, ownerId?: string) =>
			[...domainKey(identity, "debts"), "events", ...(ownerId ? [ownerId] : []), personId] as const,
		invitations: (identity: CacheIdentity) => [...domainKey(identity, "debts"), "invitations"] as const,
		ledger: (identity: CacheIdentity) => [...domainKey(identity, "debts"), "ledger"] as const,
		/** Another account's ledger, shared with the user; never mirrored into local storage. */
		ownerLedger: (identity: CacheIdentity, ownerId: string) =>
			[...domainKey(identity, "debts"), "ledger", "owner", ownerId] as const,
	},
	loans: {
		all: (identity: CacheIdentity) => domainKey(identity, "loans"),
		earlyPayoff: (identity: CacheIdentity, loanId: string | null, advanceType: string) =>
			[...scopedKey(identity, "loans"), "early-payoff", loanId, advanceType] as const,
		list: (identity: CacheIdentity) => [...scopedKey(identity, "loans"), "list"] as const,
	},
	recurring: {
		all: (identity: CacheIdentity) => domainKey(identity, "recurring"),
		payments: (identity: CacheIdentity) => [...scopedKey(identity, "recurring"), "payments"] as const,
		salaries: (identity: CacheIdentity) => [...scopedKey(identity, "recurring"), "salaries"] as const,
		subscriptions: (identity: CacheIdentity) =>
			[...scopedKey(identity, "recurring"), "subscriptions"] as const,
	},
	stores: {
		all: (identity: CacheIdentity) => domainKey(identity, "stores"),
		list: (identity: CacheIdentity) => [...domainKey(identity, "stores"), "list"] as const,
	},
	tags: {
		all: (identity: CacheIdentity) => domainKey(identity, "tags"),
		list: (identity: CacheIdentity) => [...scopedKey(identity, "tags"), "list"] as const,
	},
	transactionImports: {
		all: (identity: CacheIdentity) => domainKey(identity, "transaction-imports"),
		detail: (identity: CacheIdentity, importId: string | null) =>
			[...domainKey(identity, "transaction-imports"), "detail", importId] as const,
		pending: (identity: CacheIdentity) =>
			[...domainKey(identity, "transaction-imports"), "pending"] as const,
	},
	transactions: {
		all: (identity: CacheIdentity) => domainKey(identity, "transactions"),
		byAccount: (identity: CacheIdentity, accountId: string) =>
			[...scopedKey(identity, "transactions"), "account", accountId] as const,
		list: (identity: CacheIdentity, filters: unknown = {}) =>
			[...scopedKey(identity, "transactions"), "list", filters] as const,
	},
} as const;

type CacheDomain = keyof typeof queryKeys;

export const cacheOperationDomains = {
	account: [
		"balanceAdjustments",
		"accounts",
		"creditCards",
		"dashboard",
		"transactions",
		"accountYields",
		"budgets",
	],
	budget: ["budgets", "dashboard"],
	creditCard: ["creditCards", "creditCardStatements", "accounts", "dashboard", "budgets", "tags"],
	debt: ["debts", "dashboard", "transactions"],
	holiday: ["accountYieldHolidays", "accountYields", "accounts", "dashboard", "transactions"],
	institution: ["accounts", "creditCards", "dashboard"],
	invitation: ["debts"],
	loan: ["balanceAdjustments", "loans", "accounts", "dashboard", "transactions", "budgets"],
	recurring: [
		"tags",
		"budgets",
		"recurring",
		"accounts",
		"creditCards",
		"creditCardStatements",
		"dashboard",
		"transactions",
		"debts",
		"accountYields",
	],
	statement: [
		"tags",
		"creditCardImports",
		"creditCardStatements",
		"creditCards",
		"accounts",
		"dashboard",
		"debts",
		"transactions",
		"budgets",
	],
	store: ["stores", "transactions", "dashboard"],
	tag: ["tags", "transactions", "dashboard", "budgets"],
	transaction: [
		"tags",
		"balanceAdjustments",
		"budgets",
		"transactions",
		"accounts",
		"creditCards",
		"creditCardStatements",
		"dashboard",
		"debts",
		"accountYields",
	],
	transactionImport: [
		"transactionImports",
		"balanceAdjustments",
		"budgets",
		"transactions",
		"accounts",
		"dashboard",
		"accountYields",
	],
	yield: ["balanceAdjustments", "accountYields", "accounts", "dashboard", "transactions"],
} as const satisfies Record<string, readonly CacheDomain[]>;

export type CacheOperation = keyof typeof cacheOperationDomains;

export async function invalidateCacheOperation(
	queryClient: QueryClient,
	identity: CacheIdentity,
	operation: CacheOperation,
	options: { awaitRefetch?: boolean } = {},
): Promise<void> {
	const refresh = Promise.all(
		cacheOperationDomains[operation].map(domain =>
			refreshQueries(queryClient, {
				queryKey: queryKeys[domain].all(identity),
				refetchType: "active",
			}),
		),
	);
	// Invalidation is synchronous; persisted writes need not wait for derived reads.
	if (options.awaitRefetch) await refresh;
	else void refresh.catch(() => undefined);
}

export async function invalidateQueryKeys(
	queryClient: QueryClient,
	keys: readonly QueryKey[],
): Promise<void> {
	await Promise.all(keys.map(queryKey => refreshQueries(queryClient, { queryKey, refetchType: "active" })));
}

export async function closeImportReview(
	queryClient: QueryClient,
	identity: CacheIdentity,
	type: "credit-card" | "transaction",
	importId: string,
): Promise<void> {
	const keys = type === "transaction" ? queryKeys.transactionImports : queryKeys.creditCardImports;
	queryClient.removeQueries({ exact: true, queryKey: keys.detail(identity, importId) });
	await refreshQueries(queryClient, { queryKey: keys.pending(identity), refetchType: "active" });
}
