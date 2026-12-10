import { useMemo } from "react";
import { LuClock3 } from "react-icons/lu";
import { PendingReviewPickerDialog } from "@/components/imports/PendingReviewPickerDialog";
import type { TransactionImportSummary } from "@/lib/api";

const formatDate = (value: string) => value.split("-").reverse().join("/");

export function PendingTransactionImportsDialog({
	imports,
	onOpenChange,
	onReview,
	open,
}: {
	imports: TransactionImportSummary[];
	onOpenChange: (open: boolean) => void;
	onReview: (importId: string) => void;
	open: boolean;
}) {
	const items = useMemo(
		() =>
			imports.map(account => ({
				badge: `${account.pendingItemCount} ${account.pendingItemCount === 1 ? "transação" : "transações"}`,
				detail:
					account.firstDate && account.lastDate
						? `${formatDate(account.firstDate)} a ${formatDate(account.lastDate)}`
						: "Período não informado",
				id: account.id,
				title: account.accountName,
			})),
		[imports],
	);
	return (
		<PendingReviewPickerDialog
			description="Escolha uma conta para revisar as transações de seus extratos."
			emptySearchText="Nenhuma conta encontrada."
			icon={<LuClock3 />}
			items={items}
			onOpenChange={onOpenChange}
			onReview={onReview}
			open={open}
			searchPlaceholder="Buscar conta"
			title="Selecionar conta para revisão"
		/>
	);
}
