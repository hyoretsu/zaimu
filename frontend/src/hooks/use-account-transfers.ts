import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	type OwnershipTransfer,
	type OwnershipTransferPreview,
	ownershipTransfers,
} from "@/lib/api/account-transfers";
import { activeCurrency } from "@/lib/currency-context";
import { invalidateMutationCache } from "@/lib/mutation-cache";
import { IDLE_POLL_MS } from "@/lib/poll-interval";
import { type CacheIdentity, useCacheIdentity } from "@/lib/query-cache";
import { expectLocalEcho } from "@/lib/realtime";
import { everyDomainOperations } from "@/lib/realtime-operations";
import { useAuthStore } from "@/stores/auth";
import { removeNotifications } from "./use-notifications";

export const accountTransfersKey = (identity: CacheIdentity | null) =>
	["identity", identity, "account-transfers"] as const;
export const accountTransferPreviewKey = (identity: CacheIdentity | null, id: string) =>
	[...accountTransfersKey(identity), id] as const;

/** Puts a transfer the server returned into the list and the open preview, without refetching either. */
export function applyAccountTransfer(
	queryClient: QueryClient,
	identity: CacheIdentity | null,
	transfer: OwnershipTransfer,
) {
	queryClient.setQueryData<OwnershipTransfer[]>(accountTransfersKey(identity), rows =>
		rows?.some(row => row.id === transfer.id)
			? rows.map(row => (row.id === transfer.id ? transfer : row))
			: rows && [transfer, ...rows],
	);
	queryClient.setQueryData<OwnershipTransferPreview>(
		accountTransferPreviewKey(identity, transfer.id),
		preview => preview && { ...preview, transfer },
	);
}

export function useAccountTransfers() {
	const identity = useCacheIdentity();
	const queryClient = useQueryClient();
	const authenticated = useAuthStore(state => state.isAuthenticated);
	return useQuery({
		enabled: authenticated,
		queryFn: async ({ signal }) => {
			const result = await ownershipTransfers.list(signal);
			const previous = queryClient.getQueryData<OwnershipTransfer[]>(accountTransfersKey(identity));
			// The realtime `accepted` push already refreshes every domain; this only covers a missed push,
			// so it marks the moved data stale instead of refetching it a second time. The first load has
			// nothing to compare with: its accepted rows are history.
			if (
				previous &&
				result.some(
					row =>
						row.status === "ACCEPTED" &&
						!previous.some(old => old.id === row.id && old.status === "ACCEPTED"),
				)
			)
				await queryClient.invalidateQueries({
					predicate: query =>
						query.queryKey[0] === "identity" &&
						query.queryKey[1] === identity &&
						query.queryKey[2] !== "account-transfers",
					refetchType: "none",
				});
			return result;
		},
		queryKey: accountTransfersKey(identity),
		// Realtime `accountTransfer` pushes refresh the list; the poll is only a safety net.
		refetchInterval: IDLE_POLL_MS,
		retry: false,
	});
}

type TransferResponse = "accept" | "cancel" | "decline";

/**
 * Answers a transfer and applies the result locally: the returned transfer replaces the cached one, the
 * recipient's pending notification (deleted by the server) leaves the feed, and only an accepted transfer,
 * which moves accounts and their history, refreshes the financial data.
 */
export function useRespondAccountTransfer() {
	const identity = useCacheIdentity();
	const userId = useAuthStore(state => state.user?.id);
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ action, id, version }: { action: TransferResponse; id: string; version?: string }) => {
			// The server's push for the answer is keyed by the transfer id. Answers are final, so no later
			// push about this transfer can be missed by skipping that echo here.
			if (action !== "cancel") expectLocalEcho(id);
			return ownershipTransfers.respond(id, action, version);
		},
		onSuccess: async (transfer, { action }) => {
			applyAccountTransfer(queryClient, identity, transfer);
			if (action !== "cancel")
				removeNotifications(
					queryClient,
					userId,
					row =>
						row.type === "ACCOUNT_TRANSFER" &&
						row.payload.transferId === transfer.id &&
						row.payload.status === "PENDING",
				);
			if (action === "accept")
				await invalidateMutationCache(
					queryClient,
					{ currency: activeCurrency(), identity },
					{ awaitRefetch: true, cacheOperations: everyDomainOperations },
				);
		},
	});
}
