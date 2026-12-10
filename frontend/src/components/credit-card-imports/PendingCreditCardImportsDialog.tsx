import { useMemo } from "react";
import { LuFileClock } from "react-icons/lu";
import { PendingReviewPickerDialog } from "@/components/imports/PendingReviewPickerDialog";
import type { CreditCardImportSummary } from "@/lib/api";

const formatDate = (value: string) => value.slice(0, 10).split("-").reverse().join("/");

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
	const items = useMemo(
		() =>
			imports.map(creditCardImport => ({
				badge: `${creditCardImport.pendingItemCount} ${
					creditCardImport.pendingItemCount === 1 ? "compra" : "compras"
				}`,
				detail: `Vence ${formatDate(creditCardImport.dueDate)}`,
				id: creditCardImport.id,
				title: creditCardImport.fileName,
			})),
		[imports],
	);
	return (
		<PendingReviewPickerDialog
			description="Escolha uma fatura para revisar seus lançamentos."
			emptySearchText="Nenhuma fatura encontrada."
			icon={<LuFileClock />}
			items={items}
			onOpenChange={onOpenChange}
			onReview={onReview}
			open={open}
			searchPlaceholder="Buscar fatura"
			title="Selecionar fatura para revisão"
		/>
	);
}
