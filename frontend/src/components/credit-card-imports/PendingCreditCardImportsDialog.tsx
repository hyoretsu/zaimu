import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { LuFileClock } from "react-icons/lu";
import { PendingReviewPickerDialog } from "@/components/imports/PendingReviewPickerDialog";
import type { CreditCardImportSummary } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";

/** One row per card: its pending imports are reviewed together in a single modal. */
export function groupImportsByCard(imports: CreditCardImportSummary[]) {
	const groups = new Map<string, CreditCardImportSummary[]>();
	for (const item of imports)
		groups.set(item.creditCardId, [...(groups.get(item.creditCardId) ?? []), item]);
	return [...groups.entries()].map(([creditCardId, items]) => ({ creditCardId, items }));
}

export function PendingCreditCardImportsDialog({
	imports,
	onOpenChange,
	onReview,
	open,
}: {
	imports: CreditCardImportSummary[];
	onOpenChange: (open: boolean) => void;
	onReview: (importId: string) => void;
	open: boolean;
}) {
	const identity = useCacheIdentity();
	const cards = useQuery({
		enabled: identity !== null && open,
		queryFn: () => dataService.creditCards.getAll(),
		queryKey: queryKeys.creditCards.list(identity!),
	});
	const items = useMemo(
		() =>
			groupImportsByCard(imports).map(({ creditCardId, items: group }) => {
				const card = cards.data?.find(value => value.id === creditCardId);
				const purchases = group.reduce((total, value) => total + value.pendingItemCount, 0);
				return {
					badge: `${purchases} ${purchases === 1 ? "compra" : "compras"}`,
					detail: `${group.length} ${group.length === 1 ? "fatura" : "faturas"}`,
					id: group[0]!.id,
					title: card ? getCreditCardDisplayName(card) : "Cartão de crédito",
				};
			}),
		[cards.data, imports],
	);
	return (
		<PendingReviewPickerDialog
			description="Escolha um cartão para revisar as faturas pendentes."
			emptySearchText="Nenhum cartão encontrado."
			icon={<LuFileClock />}
			items={items}
			onOpenChange={onOpenChange}
			onReview={onReview}
			open={open}
			searchPlaceholder="Buscar cartão"
			title="Selecionar cartão para revisão"
		/>
	);
}
