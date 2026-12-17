import { useQuery } from "@tanstack/react-query";
import { getDebtsOwnersByOwnerIdPeople, postDebtsOwnersByOwnerIdPeople } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";

/**
 * People a debt split may use. A record on another person's account or card keeps its debt under
 * that owner, so the split picks from the owner's people (`ownerId`); own records use the ledger.
 */
export function useDebtPeople(ownerId?: string) {
	const identity = useCacheIdentity();
	// The own-people query shares the ledger's cache entry (same key and fetcher), so it must keep the
	// ledger shape and only narrow it through `select`; returning `ledger.people` here would poison the cache.
	const query = useQuery({
		enabled: identity !== null,
		queryFn: async () =>
			ownerId
				? await getDebtsOwnersByOwnerIdPeople({ path: { ownerId } }).then(result => result.data)
				: await dataService.debts.getLedger(),
		queryKey: ownerId
			? ([...queryKeys.debts.ledger(identity!), "owner-people", ownerId] as const)
			: queryKeys.debts.ledger(identity!),
		select: data =>
			(ownerId ? data : (data as { people: unknown[] }).people) as { id: string; name: string }[],
	});
	return {
		createPerson: (name: string) =>
			ownerId
				? postDebtsOwnersByOwnerIdPeople({ body: { name }, path: { ownerId } }).then(
						result => result.data,
					)
				: dataService.debts.createPerson(name),
		isPending: query.isPending,
		people: query.data ?? [],
	};
}
