import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LuClock3, LuFileSearch } from "react-icons/lu";
import { ActionNotice, UnavailableNotice } from "@/components/ui/ActionNotice";
import { Button } from "@/components/ui/Button";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { isQueryUnavailable } from "@/lib/query-unavailable";
import { useAuthStore } from "@/stores";
import { PendingTransactionImportsDialog } from "./PendingTransactionImportsDialog";

export function PendingTransactionImportsNotice({ onReview }: { onReview: (importId: string) => void }) {
	const isAuthenticated = useAuthStore(state => state.isAuthenticated);
	const identity = useCacheIdentity();
	const [selectionOpen, setSelectionOpen] = useState(false);
	const imports = useQuery({
		enabled: isAuthenticated && identity !== null,
		queryFn: dataService.transactionImports.getPending,
		queryKey: queryKeys.transactionImports.pending(identity!),
	});
	if (isQueryUnavailable(imports))
		return (
			<UnavailableNotice
				description="Não foi possível verificar extratos pendentes."
				onRetry={() => imports.refetch()}
				pending={imports.isFetching}
				title="Extratos indisponíveis"
			/>
		);
	if (imports.isPending) return null;
	const pendingImports = imports.data;
	if (!pendingImports?.length) return null;
	const itemCount = pendingImports.reduce(
		(sum, transactionImport) => sum + transactionImport.pendingItemCount,
		0,
	);
	return (
		<>
			<ActionNotice
				action={
					<Button
						className="cursor-pointer"
						onClick={() => {
							if (pendingImports.length === 1) {
								onReview(pendingImports[0].id);
								return;
							}
							setSelectionOpen(true);
						}}
						variant="outline"
					>
						<LuFileSearch /> Revisar
					</Button>
				}
				description={
					<>
						{pendingImports.length} {pendingImports.length === 1 ? "conta" : "contas"} ·{" "}
						{itemCount} transações
					</>
				}
				icon={<LuClock3 aria-hidden="true" className="size-5 text-amber-700" />}
				title="Extratos aguardando revisão"
				tone="warning"
			/>
			{pendingImports.length > 1 && (
				<PendingTransactionImportsDialog
					imports={pendingImports}
					onOpenChange={setSelectionOpen}
					onReview={onReview}
					open={selectionOpen}
				/>
			)}
		</>
	);
}
