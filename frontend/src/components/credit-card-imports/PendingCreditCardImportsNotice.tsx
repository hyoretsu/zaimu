import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LuFileClock, LuFileSearch } from "react-icons/lu";
import { ActionNotice, UnavailableNotice } from "@/components/ui/ActionNotice";
import { Button } from "@/components/ui/Button";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { isQueryUnavailable } from "@/lib/query-unavailable";
import { groupImportsByCard, PendingCreditCardImportsDialog } from "./PendingCreditCardImportsDialog";

export function PendingCreditCardImportsNotice({ onReview }: { onReview: (importId: string) => void }) {
	const identity = useCacheIdentity();
	const [selectionOpen, setSelectionOpen] = useState(false);
	const imports = useQuery({
		enabled: identity?.startsWith("user:") ?? false,
		queryFn: dataService.creditCardImports.getPending,
		queryKey: queryKeys.creditCardImports.pending(identity!),
	});
	if (isQueryUnavailable(imports))
		return (
			<UnavailableNotice
				description="Não foi possível verificar faturas pendentes."
				onRetry={() => imports.refetch()}
				pending={imports.isFetching}
				title="Faturas indisponíveis"
			/>
		);
	if (imports.isPending) return null;
	if (!imports.data?.length) return null;
	const purchases = imports.data.reduce((total, item) => total + item.pendingItemCount, 0);
	return (
		<>
			<ActionNotice
				action={
					<Button
						className="cursor-pointer"
						onClick={() => {
							if (groupImportsByCard(imports.data).length === 1) {
								onReview(imports.data[0]!.id);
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
						{imports.data.length} {imports.data.length === 1 ? "fatura" : "faturas"} · {purchases}{" "}
						{purchases === 1 ? "compra" : "compras"}
					</>
				}
				icon={<LuFileClock aria-hidden="true" className="size-5 text-amber-700" />}
				title="Faturas aguardando revisão"
				tone="warning"
			/>
			{groupImportsByCard(imports.data).length > 1 && (
				<PendingCreditCardImportsDialog
					imports={imports.data}
					onOpenChange={setSelectionOpen}
					onReview={onReview}
					open={selectionOpen}
				/>
			)}
		</>
	);
}
