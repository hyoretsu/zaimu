import { useQuery } from "@tanstack/react-query";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";

const none: ReadonlySet<string> = new Set();

/** Ids of the transactions that are a loan's disbursement credit: the contract owns their value, date, account and fees. */
export function useLoanDisbursementIds(): ReadonlySet<string> {
	const identity = useCacheIdentity();
	const { data } = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.loans.getAll(),
		queryKey: queryKeys.loans.list(identity!),
		select: loans =>
			new Set(
				loans.flatMap(loan =>
					loan.contractBook?.disbursementTransactionId
						? [loan.contractBook.disbursementTransactionId]
						: [],
				),
			),
	});
	return data ?? none;
}
