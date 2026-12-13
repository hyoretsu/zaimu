import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type AccountNickname, dataShares } from "@/lib/api/data-shares";
import { invalidateQueryKeys, queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { useAuthStore } from "@/stores/auth";

const accountNicknamesKey = (identity: ReturnType<typeof useCacheIdentity>) =>
	["identity", identity, "account-nicknames"] as const;

/** Nicknames the user gave to other people's shared accounts and cards, by financial account id. */
export function useAccountNicknames(): ReadonlyMap<string, string> {
	const identity = useCacheIdentity();
	const authenticated = useAuthStore(state => state.isAuthenticated);
	const { data } = useQuery({
		enabled: authenticated,
		queryFn: ({ signal }) => dataShares.nicknames(signal),
		queryKey: accountNicknamesKey(identity),
		retry: false,
	});
	return new Map(
		(data ?? []).flatMap(item => (item.nickname ? [[item.financialAccountId, item.nickname]] : [])),
	);
}

/** Replaces (or, for a cleared nickname, removes) one account's entry in the cached nicknames. */
export function upsertAccountNickname(rows: readonly AccountNickname[], saved: AccountNickname) {
	const others = rows.filter(row => row.financialAccountId !== saved.financialAccountId);
	return saved.nickname ? [...others, saved] : others;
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
		onSuccess: async saved => {
			queryClient.setQueryData<AccountNickname[]>(
				accountNicknamesKey(identity),
				rows => rows && upsertAccountNickname(rows, saved),
			);
			// Account and card reads label shared rows with the nickname (dataService `withAccountNicknames`).
			if (identity)
				await invalidateQueryKeys(queryClient, [
					queryKeys.accounts.all(identity),
					queryKeys.creditCards.all(identity),
				]);
		},
	});
}
