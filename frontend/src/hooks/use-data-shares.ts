import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	type DataShare,
	type DataShareColor,
	type DataShareRuleInput,
	dataShares,
} from "@/lib/api/data-shares";
import { pendingPollInterval } from "@/lib/poll-interval";
import { useCacheIdentity } from "@/lib/query-cache";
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
		refetchInterval: query => pendingPollInterval(query.state.data),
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

/** One mutation for every share action; the lists and every shared view refetch afterwards. */
export function useDataShareAction() {
	const identity = useCacheIdentity();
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
		onSuccess: () =>
			queryClient.invalidateQueries({
				predicate: query => query.queryKey[0] === "identity" && query.queryKey[1] === identity,
			}),
	});
}
