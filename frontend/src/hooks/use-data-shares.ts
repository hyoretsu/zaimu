import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	type DataShare,
	type DataShareColor,
	type DataShareRuleInput,
	dataShares,
} from "@/lib/api/data-shares";
import { activeCurrency } from "@/lib/currency-context";
import { invalidateMutationCache } from "@/lib/mutation-cache";
import { IDLE_POLL_MS } from "@/lib/poll-interval";
import { useCacheIdentity } from "@/lib/query-cache";
import { everyDomainOperations } from "@/lib/realtime-operations";
import { useAuthStore } from "@/stores/auth";

export const dataSharesKey = (identity: ReturnType<typeof useCacheIdentity>) =>
	["identity", identity, "data-shares"] as const;

/** Shares sent and received by the signed-in user; guests have none. */
export function useDataShares() {
	const identity = useCacheIdentity();
	const authenticated = useAuthStore(state => state.isAuthenticated);
	return useQuery({
		enabled: authenticated,
		queryFn: ({ signal }) => dataShares.list(signal),
		queryKey: dataSharesKey(identity),
		// Realtime `dataShare` pushes refresh the list; the poll is only a safety net.
		refetchInterval: IDLE_POLL_MS,
		retry: false,
	});
}

/** Owners that currently share data with the user, for the view selector and owner badges. */
export function useIncomingShares(): DataShare[] {
	const userId = useAuthStore(state => state.user?.id);
	const { data } = useDataShares();
	return (data ?? []).filter(share => share.recipientId === userId && share.status === "ACCEPTED");
}

type Action =
	| { kind: "accept" | "decline" | "revoke"; id: string }
	| { kind: "color"; id: string; color: DataShareColor | null }
	| { kind: "create"; recipientEmail: string; rules: DataShareRuleInput[] }
	| { kind: "removeRule"; id: string; ruleId: string }
	| { kind: "replaceRules"; id: string; rules: DataShareRuleInput[] };

const statusRank: Record<DataShare["status"], number> = { ACCEPTED: 1, DECLINED: 2, PENDING: 0, REVOKED: 2 };

/**
 * Applies a share the server returned to the cached list, keeping the server's order (pending, accepted,
 * then ended; newest first). A declined invitation is deleted on the server, so it leaves the list.
 */
export function upsertDataShare(rows: readonly DataShare[], share: DataShare): DataShare[] {
	const others = rows.filter(row => row.id !== share.id);
	if (share.status === "DECLINED") return others;
	return [...others, share].sort(
		(a, b) =>
			statusRank[a.status] - statusRank[b.status] ||
			b.createdAt.localeCompare(a.createdAt) ||
			a.id.localeCompare(b.id),
	);
}

/**
 * Whether the action changes which data the acting user can see. Only the recipient sees someone else's
 * data, so only accepting or ending a share as the recipient does; owner actions (create, rules, revoke)
 * and colours never change the owner's own views.
 */
export const shareActionChangesViews = (kind: Action["kind"], share: DataShare, userId: string | undefined) =>
	share.recipientId === userId && (kind === "accept" || kind === "revoke");

/** One mutation for every share action; the list takes the returned share and views refresh only when they change. */
export function useDataShareAction() {
	const identity = useCacheIdentity();
	const userId = useAuthStore(state => state.user?.id);
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (action: Action) => {
			switch (action.kind) {
				case "accept":
					return dataShares.accept(action.id);
				case "color":
					return dataShares.color(action.id, action.color);
				case "create":
					return dataShares.create({ recipientEmail: action.recipientEmail, rules: action.rules });
				case "decline":
					return dataShares.decline(action.id);
				case "removeRule":
					return dataShares.removeRule(action.id, action.ruleId);
				case "replaceRules":
					return dataShares.replaceRules(action.id, action.rules);
				case "revoke":
					return dataShares.revoke(action.id);
			}
		},
		onSuccess: async (share, action) => {
			queryClient.setQueryData<DataShare[]>(
				dataSharesKey(identity),
				rows => rows && upsertDataShare(rows, share),
			);
			if (shareActionChangesViews(action.kind, share, userId))
				await invalidateMutationCache(
					queryClient,
					{ currency: activeCurrency(), identity },
					{ awaitRefetch: true, cacheOperations: everyDomainOperations },
				);
		},
	});
}
