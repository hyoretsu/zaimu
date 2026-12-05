import { useQuery } from "@tanstack/react-query";
import { useCacheIdentity } from "@/lib/query-cache";
import {
	getFinancialInstitutionsReserved,
	type GetFinancialInstitutionsReservedResponse,
} from "./generated/api";

/** Institution discovered by bank sync: only name and logo are known and every configuration field may be null. */
export type ReservedInstitution = GetFinancialInstitutionsReservedResponse[number];

/**
 * Reserved institutions, hidden from selectors but listed where users and admins complete or merge them.
 * Keyed under the suggestion catalog so institution mutations refresh it with the other catalogs.
 */
export function useReservedInstitutions({ enabled = true }: { enabled?: boolean } = {}) {
	const identity = useCacheIdentity();
	return useQuery({
		enabled,
		queryFn: () => getFinancialInstitutionsReserved({}).then(result => result.data),
		queryKey: ["identity", identity, "suggestion-institutions", "reserved"],
	});
}
