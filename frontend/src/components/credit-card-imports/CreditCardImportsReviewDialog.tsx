import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ImportDialog, ImportDialogContent } from "@/components/imports";
import { DialogBody, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/Dialog";
import { isBankSyncCreditCardImport } from "@/lib/credit-card-import-label";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { CreditCardImportReviewDialog } from "./CreditCardImportReviewDialog";

/**
 * Reviews a pending card import. When the card has other pending imports (statement files, bank sync
 * statements), they all open in one modal as collapsible sections; the requested one starts expanded.
 */
export function CreditCardImportsReviewDialog({
	bankSyncOnly = false,
	importId,
	onOpenChange,
	open,
}: {
	/** Lists only bank sync imports as sections, leaving uploaded statement files out. */
	bankSyncOnly?: boolean;
	importId: null | string;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const identity = useCacheIdentity();
	const pending = useQuery({
		enabled: identity !== null && open && Boolean(importId),
		queryFn: dataService.creditCardImports.getPending,
		queryKey: queryKeys.creditCardImports.pending(identity!),
		staleTime: 0,
	});
	const [expanded, setExpanded] = useState<{ anchor: null | string; ids: string[] }>({
		anchor: null,
		ids: [],
	});
	if (expanded.anchor !== importId) setExpanded({ anchor: importId, ids: importId ? [importId] : [] });
	const found = pending.data?.find(item => item.id === importId)?.creditCardId;
	// The requested import leaves the pending list once reviewed; its card must stay known meanwhile.
	const [cardId, setCardId] = useState<null | string>(null);
	if (!open && cardId !== null) setCardId(null);
	else if (found && found !== cardId) setCardId(found);
	const siblings = (
		cardId && pending.data
			? pending.data.filter(
					item =>
						item.creditCardId === cardId && (!bankSyncOnly || isBankSyncCreditCardImport(item)),
				)
			: []
	)
		// Fewest pending items first, then the most recent statement.
		.sort((a, b) => a.pendingItemCount - b.pendingItemCount || b.dueDate.localeCompare(a.dueDate));
	// Keep the single-review dialog until the siblings are known; a lone import never needs sections.
	if (siblings.length < 2)
		return <CreditCardImportReviewDialog importId={importId} onOpenChange={onOpenChange} open={open} />;
	const toggle = (id: string) =>
		setExpanded(current => ({
			...current,
			ids: current.ids.includes(id) ? current.ids.filter(value => value !== id) : [...current.ids, id],
		}));
	return (
		<ImportDialog onOpenChange={onOpenChange} open={open}>
			<ImportDialogContent className="sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle>Revisar importações do cartão</DialogTitle>
					<DialogDescription>
						{siblings.length} importações aguardando revisão. Expanda uma para revisar seus
						lançamentos.
					</DialogDescription>
				</DialogHeader>
				<DialogBody>
					<div className="grid grid-cols-[minmax(0,1fr)] gap-3">
						{siblings.map(summary => (
							<CreditCardImportReviewDialog
								embedded={{ onToggle: () => toggle(summary.id), summary }}
								importId={summary.id}
								key={summary.id}
								onOpenChange={next => {
									// An embedded review closes itself once nothing is left to review.
									if (!next) {
										setExpanded(current => ({
											...current,
											ids: current.ids.filter(value => value !== summary.id),
										}));
										if (siblings.length <= 1) onOpenChange(false);
									}
								}}
								open={expanded.ids.includes(summary.id)}
							/>
						))}
					</div>
				</DialogBody>
			</ImportDialogContent>
		</ImportDialog>
	);
}
