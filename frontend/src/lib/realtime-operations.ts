import type { CacheMutationMeta } from "./mutation-cache";

export type CacheOperations = NonNullable<CacheMutationMeta["cacheOperations"]>;

/** What a pushed `domain` event carries besides its aggregate type. */
export interface RealtimeEventDetails {
	eventType?: string;
	payload?: unknown;
}

/** Every domain read: an accepted transfer, or a share starting or stopping to cover data, can change any of them. */
export const everyDomainOperations = [
	"budget",
	"holiday",
	"loan",
	"recurring",
	"statement",
	"store",
	"transaction",
	"transactionImport",
] as const satisfies CacheOperations;

const operationsByAggregate: Record<string, CacheOperations> = {
	account: ["account"],
	accountTransfer: ["accountTransfer"],
	creditCard: ["creditCard"],
	creditCardImport: ["statement"],
	dataShare: ["dataShare"],
	debt: ["debt"],
	financialAccount: ["account"],
	loan: ["loan"],
	referenceRate: ["account"],
	schedule: ["recurring"],
	transaction: ["transaction"],
};

/** Transfer and share events whose effect reaches financial data, not only the invitation lists. */
const dataChangingEvents: Record<string, ReadonlySet<string>> = {
	accountTransfer: new Set(["accepted"]),
	dataShare: new Set(["accepted", "revoked", "rules_changed"]),
};

/** Reviews that also leave an `AppNotification` for the users the event reaches. */
const notifyingAccountEvents = new Set(["account.institution.reviewed", "account.network.reviewed"]);

/** Debt invitation writes leave an `AppNotification` for the counterpart. */
const debtInvitationPath = /^\/debts\/(?:people\/[^/]+\/invite|invitations\/[^/]+\/(?:accept|decline))\/?$/;

const pathnameOf = (payload: unknown) =>
	payload && typeof payload === "object" && "pathname" in payload && typeof payload.pathname === "string"
		? payload.pathname
		: undefined;

export function realtimeCacheOperations(
	aggregateType: string,
	{ eventType, payload }: RealtimeEventDetails = {},
): CacheOperations {
	const pathname = pathnameOf(payload);
	// These writes go through broader routers (institutions, shares) but only change one list.
	if (pathname?.startsWith("/financial-institutions/notifications")) return ["notification"];
	if (pathname?.startsWith("/shares/nicknames")) return ["accountNickname"];
	const operations = operationsByAggregate[aggregateType] ?? [];
	if (eventType && dataChangingEvents[aggregateType]?.has(eventType))
		return [...operations, ...everyDomainOperations];
	if (
		(aggregateType === "account" && eventType && notifyingAccountEvents.has(eventType)) ||
		(aggregateType === "debt" && pathname && debtInvitationPath.test(pathname))
	)
		return [...operations, "notification"];
	return operations;
}
