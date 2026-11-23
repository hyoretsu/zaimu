import { useQuery } from "@tanstack/react-query";
import { getCreditCardImportsByIdDebtPeople, postCreditCardImportsByIdDebtPeople } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";

/**
 * People a debt split may use. Inside a card statement import they belong to the card owner
 * (the import is stored under them), which may differ from the signed-in user on shared cards.
 */
export function useDebtPeople(importId?: string) {
	const identity = useCacheIdentity();
	const query = useQuery({
		enabled: identity !== null,
		queryFn: async () =>
			importId
				? await getCreditCardImportsByIdDebtPeople({ path: { id: importId } }).then(
						result => result.data,
					)
				: await dataService.debts.getLedger().then(ledger => ledger.people),
		queryKey: importId
			? ([...queryKeys.debts.ledger(identity!), "import-people", importId] as const)
			: queryKeys.debts.ledger(identity!),
	});
	return {
		createPerson: (name: string) =>
			importId
				? postCreditCardImportsByIdDebtPeople({ body: { name }, path: { id: importId } }).then(
						result => result.data,
					)
				: dataService.debts.createPerson(name),
		isPending: query.isPending,
		people: (query.data ?? []) as { id: string; name: string }[],
	};
}
