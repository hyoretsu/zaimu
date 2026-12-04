import type { CacheNamespace } from "~/shared/infra/cache";
import type { EventEnvelope } from "./events";

export const paymentCardNamespaces = (cardIds: unknown): CacheNamespace[] => {
	if (!Array.isArray(cardIds)) return [];
	const ids = cardIds.filter(
		(id): id is string => typeof id === "string" && id.length > 0 && id.length <= 36,
	);
	return ids.length
		? ["credit-cards:overview", ...ids.map(id => `credit-cards:${id}:statements` as const)]
		: [];
};

type NamespaceResolver = (event: EventEnvelope) => CacheNamespace[];

export const syncCacheNamespaces: CacheNamespace[] = [
	"accounts:detail",
	"accounts:list",
	"accounts:rate-history",
	"accounts:yields",
	"credit-cards:overview",
	"credit-cards:statements",
	"currencies:preferences",
	"dashboard",
	"debts:events",
	"debts:invitations",
	"debts:overview",
	"imports:pending",
	"imports:detail",
	"loans:detail",
	"loans:history",
	"loans:installments",
	"loans:list",
	"schedules:detail",
	"schedules:history",
	"schedules:overview",
	"stores:list",
	"transactions:list",
	"transactions:detail",
];

const detail =
	(prefix: "imports:detail" | "transactions:detail"): NamespaceResolver =>
	event => [`${prefix}:${event.aggregateId}`];

export const cacheInvalidationMatrix: Record<string, NamespaceResolver> = {
	account: () => [
		"accounts:detail",
		"accounts:list",
		"accounts:rate-history",
		"accounts:yields",
		"dashboard",
		"transactions:list",
	],
	accountTransfer: () => syncCacheNamespaces,
	creditCard: event => [
		"accounts:detail",
		"accounts:list",
		"credit-cards:overview",
		`credit-cards:${event.aggregateId}:statements`,
		"debts:events",
		"debts:overview",
		"dashboard",
		"transactions:list",
	],
	creditCardImport: event => [
		"schedules:detail",
		"schedules:history",
		"schedules:overview",
		"accounts:detail",
		"accounts:list",
		"credit-cards:overview",
		"credit-cards:statements",
		"debts:events",
		"debts:overview",
		"dashboard",
		"transactions:list",
		"imports:pending",
		...detail("imports:detail")(event),
	],
	currencyPreference: () => ["currencies:preferences", "dashboard"],
	dataShare: () => syncCacheNamespaces,
	debt: () => ["debts:events", "debts:invitations", "debts:overview", "dashboard", "transactions:list"],
	financialAccount: () => [
		"credit-cards:overview",
		"credit-cards:statements",
		"accounts:detail",
		"accounts:list",
		"accounts:rate-history",
		"accounts:yields",
		"dashboard",
		// Deleting an account nulls LoanPayment.financialAccountId, which loan reads expose.
		"loans:detail",
		"loans:installments",
		"transactions:list",
	],
	loan: () => [
		"accounts:detail",
		"accounts:list",
		"accounts:yields",
		"dashboard",
		// A loan linked to a debt person keeps a managed debt event in sync with its cost.
		"debts:events",
		"debts:overview",
		"loans:detail",
		"loans:history",
		"loans:installments",
		"loans:list",
		"transactions:list",
	],
	monthlyBudget: () => ["dashboard"],
	referenceRate: () => [
		"accounts:detail",
		"accounts:list",
		"accounts:rate-history",
		"accounts:yields",
		"dashboard",
		"transactions:list",
	],
	schedule: () => [
		"credit-cards:statements",
		"debts:events",
		"debts:overview",
		"accounts:detail",
		"accounts:list",
		"credit-cards:overview",
		"dashboard",
		// Income schedules pay linked loans when they materialize.
		"loans:detail",
		"loans:history",
		"loans:installments",
		"loans:list",
		"schedules:detail",
		"schedules:history",
		"schedules:overview",
		"transactions:list",
	],
	store: () => ["stores:list", "transactions:list"],
	sync: event => {
		const payload = event.payload as { domain?: string; aggregateIds?: string[] } | null;
		const domain = payload?.domain;
		if (!domain || domain === "sync" || !cacheInvalidationMatrix[domain]) return syncCacheNamespaces;
		return [
			...new Set([
				...cacheInvalidationMatrix[domain](event),
				...(domain === "transaction"
					? ["credit-cards:overview" as const, "credit-cards:statements" as const]
					: []),
				...(payload?.aggregateIds ?? []).flatMap(aggregateId =>
					cacheInvalidationMatrix[domain]({ ...event, aggregateId }),
				),
			]),
		];
	},
	transaction: event => [
		...paymentCardNamespaces(
			(event.payload as { paymentCreditCardIds?: unknown } | null)?.paymentCreditCardIds,
		),
		"accounts:detail",
		"accounts:list",
		"dashboard",
		"debts:events",
		"debts:overview",
		"transactions:list",
		...detail("transactions:detail")(event),
	],
	transactionImport: event => [
		"schedules:detail",
		"schedules:history",
		"schedules:overview",
		"accounts:detail",
		"accounts:list",
		"debts:events",
		"debts:overview",
		"dashboard",
		"transactions:list",
		"imports:pending",
		...detail("imports:detail")(event),
	],
	// Country, time zone and invoice timing move "today", statement cycles and holiday calendars of every
	// namespace the user reads, so they retire all of them (the dashboard included).
	userPreference: () => syncCacheNamespaces,
};

export const namespacesForEvent = (event: EventEnvelope) => {
	const namespaces = cacheInvalidationMatrix[event.aggregateType]?.(event) ?? [];
	return [
		...new Set<CacheNamespace>([
			...namespaces,
			...(event.aggregateType !== "transaction" && namespaces.includes("transactions:list")
				? ["transactions:detail" as const]
				: []),
		]),
	];
};

export type GlobalCacheWriteScope = "admin" | "always";
interface GlobalCacheWrite {
	methods?: readonly string[];
	pattern: RegExp;
	reason: string;
	/** `always`: any successful call changes shared data. `admin`: only when the caller is an administrator. */
	scope: GlobalCacheWriteScope;
}

/**
 * Writes whose effect is not scoped to the caller: a shared catalog (holiday calendars, tax tables,
 * institution rules) that feeds the cached view of an arbitrary set of users. The affected users cannot
 * be listed from the request, so a successful call retires every cached entry through `cache:epoch`.
 */
export const globalCacheWrites: readonly GlobalCacheWrite[] = [
	{
		pattern: /^\/admin\/yield-calendar(?:\/|$)/,
		reason: "yield-calendar",
		scope: "always",
	},
	{ pattern: /^\/admin\/taxes(?:\/|$)/, reason: "taxes", scope: "always" },
	{
		// Resetting failed units changes the collection progress that the dashboard shows to every holder.
		methods: ["POST"],
		pattern: /^\/financial-history\/(?:collections\/[^/]+\/retry|admin\/coverage\/complete)\/?$/,
		reason: "currency-history",
		scope: "always",
	},
	{
		pattern: /^\/financial-institutions\/review(?:\/|$)/,
		reason: "institution-catalog",
		scope: "always",
	},
	{
		methods: ["PATCH"],
		pattern: /^\/financial-institutions\/[^/]+\/?$/,
		reason: "institution-catalog",
		scope: "always",
	},
	{
		// An administrator's proposal is approved in the same call and changes the global catalog.
		methods: ["POST"],
		pattern:
			/^\/financial-institutions(?:\/?$|\/[^/]+\/(?:update-proposal|merge-proposal|card-rules-proposal|profiles|policies)\/?$)/,
		reason: "institution-catalog",
		scope: "admin",
	},
];

export const globalCacheWriteFor = (method: string, pathname: string) =>
	globalCacheWrites.find(
		entry => (!entry.methods || entry.methods.includes(method)) && entry.pattern.test(pathname),
	);
