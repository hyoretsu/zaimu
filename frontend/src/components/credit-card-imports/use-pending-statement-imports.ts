import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";

interface StatementRef {
	creditCardId: string;
	dueDate: string;
	statementDate: string;
}

/** Pending card imports (shared query) plus a matcher that returns the ones belonging to a statement. */
export function usePendingStatementImports() {
	const identity = useCacheIdentity();
	const imports = useQuery({
		enabled: identity?.startsWith("user:") ?? false,
		queryFn: dataService.creditCardImports.getPending,
		queryKey: queryKeys.creditCardImports.pending(identity!),
	});
	const data = imports.data;
	return useCallback(
		({ creditCardId, dueDate, statementDate }: StatementRef) =>
			data?.filter(
				item =>
					item.creditCardId === creditCardId &&
					(item.statementDate === statementDate.slice(0, 10) ||
						item.dueDate === dueDate.slice(0, 10)),
			) ?? [],
		[data],
	);
}
