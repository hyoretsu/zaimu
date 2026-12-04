import Elysia from "elysia";
import { requireUserId } from "~/modules/auth";
import { shareAffectedUserIds } from "~/modules/sharing/application/data-shares";
import {
	globalCacheWriteFor,
	namespacesForEvent,
	paymentCardNamespaces,
} from "~/shared/application/cache-invalidation";
import { createEventEnvelope } from "~/shared/application/events";
import type { CacheNamespace } from "~/shared/infra/cache";
import { distributedCache } from "~/shared/infra/cache";
import { appendGlobalCacheInvalidation } from "~/shared/infra/cache/global-invalidation";
import { PostgresOutbox } from "~/shared/infra/outbox";
import { queryRaw } from "~/shared/infra/sql";
import { afterMutationCommit, runMutationRequest } from "./mutation-transaction";

const outbox = new PostgresOutbox();

export const debtResourceId = (pathname: string) =>
	pathname.match(/^\/debts\/(?:events|people|invitations)\/([^/]+)/)?.[1];

async function debtAffectedUserIds(resourceId: string | undefined) {
	if (!resourceId) return [];
	const rows = await queryRaw<{ userId: string }>(
		`WITH target_event AS (
			SELECT "createdByUserId", "connectionId", "debtPersonId" FROM "public"."DebtEvent" WHERE "id" = $1
		), target_person AS (
			SELECT "userId", "connectionId" FROM "public"."DebtPerson" WHERE "id" = $1
		), target_connections AS (
			SELECT "id", "requesterId", "recipientId" FROM "public"."DebtConnection"
			WHERE "id" = $1
			   OR "id" IN (SELECT "connectionId" FROM target_event WHERE "connectionId" IS NOT NULL)
			   OR "id" IN (SELECT "connectionId" FROM target_person WHERE "connectionId" IS NOT NULL)
		)
		SELECT "createdByUserId" AS "userId" FROM target_event
		UNION SELECT "userId" FROM target_person
		UNION SELECT "requesterId" FROM target_connections
		UNION SELECT "recipientId" FROM target_connections
		UNION SELECT visibility."userId" FROM "public"."DebtEventVisibility" visibility WHERE visibility."eventId" = $1`,
		[resourceId],
	);
	return rows.map(row => row.userId);
}

async function creditAffectedUserIds(userId: string) {
	const rows = await queryRaw<{ userId: string }>(
		`SELECT CASE WHEN "requesterId"=$1 THEN "recipientId" ELSE "requesterId" END AS "userId" FROM "DebtConnection" WHERE "status" IN ('PENDING', 'ACCEPTED') AND ("requesterId"=$1 OR "recipientId"=$1)`,
		[userId],
	);
	return rows.map(row => row.userId);
}

async function isAdminUser(userId: string) {
	const [user] = await queryRaw<{ role: string | null }>('SELECT "role" FROM "user" WHERE "id"=$1', [
		userId,
	]);
	return user?.role === "ADMIN";
}

/** Prefixes whose writes can create or change a debt event that a connected counterpart also sees. */
const debtCounterpartPrefixes = [
	"/credit-cards",
	"/credit-card-imports",
	"/loans",
	"/recurring",
	"/sync",
	"/transactions",
];

/** POST endpoints that only compute a preview: they must neither fence nor invalidate caches. */
const readOnlyWrites = [/^\/loans\/[^/]+\/simulate\/?$/];

export const writeNamespaces = (pathname: string): CacheNamespace[] => {
	if (readOnlyWrites.some(pattern => pattern.test(pathname))) return [];
	const { aggregateId, aggregateType } = aggregateForPath(pathname);
	const namespaces = namespacesForEvent(
		createEventEnvelope({
			aggregateId: aggregateId ?? "all",
			aggregateType,
			correlationId: "cache-write",
			eventType: "updated",
			payload: {},
			userIds: [],
		}),
	);
	if (!aggregateId && (aggregateType === "creditCardImport" || aggregateType === "transactionImport"))
		namespaces.push("imports:detail");
	if (aggregateType === "transaction" && (!aggregateId || pathname.includes("/transfer-suggestions/")))
		namespaces.push("transactions:detail");
	return [...new Set(namespaces)];
};

const aggregateForPath = (pathname: string) => {
	const [root, id] = pathname.split("/").filter(Boolean);
	const aggregateType =
		(
			{
				"account-transfers": "accountTransfer",
				"balance-adjustments": "financialAccount",
				"country-preferences": "userPreference",
				"credit-card-imports": "creditCardImport",
				"credit-cards": "creditCard",
				"currency-preferences": "currencyPreference",
				debts: "debt",
				"financial-account-yield-holidays": "financialAccount",
				"financial-account-yields": "financialAccount",
				"financial-accounts": "financialAccount",
				"financial-institutions": "financialAccount",
				"invoice-payment-preferences": "userPreference",
				loans: "loan",
				"monthly-budgets": "monthlyBudget",
				recurring: "schedule",
				salaries: "schedule",
				shares: "dataShare",
				stores: "store",
				subscriptions: "schedule",
				sync: "sync",
				"time-zone-preferences": "userPreference",
				"transaction-imports": "transactionImport",
				transactions: "transaction",
			} as Record<string, string>
		)[root ?? ""] ?? "unknown";
	return { aggregateId: id && id.length <= 36 ? id : undefined, aggregateType };
};

const eventTypeForMethod = (method: string) => {
	if (method === "POST") return "created";
	if (method === "DELETE") return "deleted";
	return "updated";
};

export const DataConsistencyPlugin = new Elysia({ name: "DataConsistencyPlugin" })
	.wrap((handler, request) => async () => {
		const handle = async () => (await handler(request)) as unknown as Response;
		if (
			["GET", "HEAD", "OPTIONS"].includes(request.method) ||
			new URL(request.url).pathname === "/batch" ||
			(writeNamespaces(new URL(request.url).pathname).length === 0 &&
				!globalCacheWriteFor(request.method, new URL(request.url).pathname))
		)
			return handle();
		return runMutationRequest(handle);
	})
	.derive(async ({ request, body }) => {
		const pathname = new URL(request.url).pathname;
		if (pathname === "/batch" || ["GET", "HEAD", "OPTIONS"].includes(request.method))
			return { cacheGlobalWrite: undefined, cacheWriteFence: null };
		const namespaces = writeNamespaces(pathname);
		const cacheGlobalWrite = globalCacheWriteFor(request.method, pathname);
		if (namespaces.length === 0) return { cacheGlobalWrite, cacheWriteFence: null };
		const userId = await requireUserId(request);
		const paymentCreditCardIds: string[] = [];
		if (pathname.startsWith("/transactions")) {
			const cardId =
				body && typeof body === "object" && "paymentCreditCardId" in body
					? body.paymentCreditCardId
					: undefined;
			if (typeof cardId === "string") paymentCreditCardIds.push(cardId);
			const transactionId = pathname.match(/^\/transactions\/([^/]+)$/)?.[1];
			if (transactionId && ["PATCH", "DELETE"].includes(request.method)) {
				const rows = await queryRaw<{ paymentCreditCardId: string | null }>(
					'SELECT "paymentCreditCardId" FROM "Transaction" WHERE "id"=$1 AND "userId"=$2',
					[transactionId, userId],
				);
				for (const row of rows)
					if (row.paymentCreditCardId) paymentCreditCardIds.push(row.paymentCreditCardId);
			}
			namespaces.push(...paymentCardNamespaces(paymentCreditCardIds));
		}

		await queryRaw(`SELECT set_config('zaimu.request_user',$1,true)`, [userId]);
		const transferId = pathname.match(/^\/account-transfers\/([^/]+)/)?.[1];
		const transferUsers = transferId
			? await queryRaw<{ senderId: string; recipientId: string }>(
					`SELECT "senderId","recipientId" FROM "AccountTransfer" WHERE "id"=$1 AND ("senderId"=$2 OR "recipientId"=$2)`,
					[transferId, userId],
				)
			: [];
		const affectedUserIds = transferUsers.length
			? transferUsers.flatMap(row => [row.senderId, row.recipientId])
			: pathname.startsWith("/debts")
				? await debtAffectedUserIds(debtResourceId(pathname))
				: debtCounterpartPrefixes.some(prefix => pathname.startsWith(prefix))
					? await creditAffectedUserIds(userId)
					: [];
		const shareUsers = pathname.startsWith("/shares")
			? await queryRaw<{ ownerId: string; recipientId: string }>(
					`SELECT "ownerId","recipientId" FROM "DataShare" WHERE "id"=$1 AND ("ownerId"=$2 OR "recipientId"=$2)`,
					[pathname.match(/^\/shares\/([^/]+)/)?.[1] ?? "", userId],
				)
			: [];
		const userIds = [
			...new Set([
				userId,
				...affectedUserIds,
				...shareUsers.flatMap(row => [row.ownerId, row.recipientId]),
				...(await shareAffectedUserIds(userId)),
			]),
		];
		const tokens = await Promise.all(
			userIds.map(affectedUserId => distributedCache.beginWrite(affectedUserId, namespaces)),
		);
		const fenceTokens = Object.fromEntries(userIds.map((id, index) => [id, tokens[index]]));
		return {
			cacheGlobalWrite,
			cacheWriteFence: {
				fenceTokens,
				namespaces: [...new Set(namespaces)],
				pathname,
				paymentCreditCardIds,
				userId,
				userIds,
			},
		};
	})
	.onAfterHandle(async ({ cacheGlobalWrite, cacheWriteFence, request, response, set }) => {
		if (Number(set.status ?? 200) >= 400) return;
		if (
			cacheGlobalWrite &&
			(cacheGlobalWrite.scope === "always" || (await isAdminUser(await requireUserId(request))))
		) {
			// Durable (outbox, same transaction) and immediate (after commit, so the next read sees the new data).
			await appendGlobalCacheInvalidation(cacheGlobalWrite.reason);
			afterMutationCommit(() => distributedCache.invalidateAll());
		}
		if (!cacheWriteFence) return;
		const aggregate = aggregateForPath(cacheWriteFence.pathname);
		const responseId =
			response && typeof response === "object" && "id" in response && typeof response.id === "string"
				? response.id
				: undefined;
		const debtUserIds = cacheWriteFence.pathname.startsWith("/debts")
			? await debtAffectedUserIds(responseId ?? debtResourceId(cacheWriteFence.pathname))
			: [];
		const userIds = [...new Set([...cacheWriteFence.userIds, ...debtUserIds])];
		const eventId = crypto.randomUUID();
		if (!cacheWriteFence.pathname.startsWith("/sync"))
			await outbox.append(
				createEventEnvelope({
					aggregateId: aggregate.aggregateId ?? cacheWriteFence.userId,
					aggregateType: aggregate.aggregateType,
					correlationId: request.headers.get("x-correlation-id")?.slice(0, 36) || eventId,
					eventId,
					eventType: eventTypeForMethod(request.method),
					payload: {
						method: request.method,
						pathname: cacheWriteFence.pathname,
						paymentCreditCardIds: cacheWriteFence.paymentCreditCardIds,
					},
					userIds,
				}),
			);
		afterMutationCommit(() =>
			Promise.all(
				userIds.map(userId =>
					distributedCache.finishWrite(
						userId,
						cacheWriteFence.namespaces,
						cacheWriteFence.fenceTokens[userId],
					),
				),
			),
		);
	})
	.as("global");
