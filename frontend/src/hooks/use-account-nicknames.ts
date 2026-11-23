import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { dataShares } from "@/lib/api/data-shares";
import { useCacheIdentity } from "@/lib/query-cache";
import { useAuthStore } from "@/stores/auth";

/** Nicknames the user gave to other people's shared accounts and cards, by financial account id. */
export function useAccountNicknames(): ReadonlyMap<string, string> {
	const identity = useCacheIdentity();
	const authenticated = useAuthStore(state => state.isAuthenticated);
	const { data } = useQuery({
		enabled: authenticated,
		queryFn: ({ signal }) => dataShares.nicknames(signal),
		queryKey: ["identity", identity, "account-nicknames"],
		retry: false,
	});
	return new Map(
		(data ?? []).flatMap(item => (item.nickname ? [[item.financialAccountId, item.nickname]] : [])),
	);
}

export function useSetAccountNickname() {
	const identity = useCacheIdentity();
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			financialAccountId,
			nickname,
		}: {
			financialAccountId: string;
			nickname: null | string;
		}) => dataShares.setNickname(financialAccountId, nickname),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: ["identity", identity, "account-nicknames"] }),
	});
}
