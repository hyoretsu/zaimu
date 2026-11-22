import { useState } from "react";
import { LuFileUp, LuPlus, LuScale, LuSend } from "react-icons/lu";
import { AccountTransferDialog } from "@/components/account-transfers";
import { ImportTransactionsDialog, TransactionImportReviewDialog } from "@/components/transaction-imports";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { FloatingActionMenu } from "@/components/ui/FloatingActionMenu";
import type { FinancialInstitution } from "@/lib/api";
import { BalanceAdjustmentsDialog } from "./BalanceAdjustmentsDialog";
import { CreateFinancialAccountDialog } from "./CreateFinancialAccountDialog";

/** Floating create/adjust/import/transfer actions of an institution's accounts modal, scoped to that institution. */
export function InstitutionFloatingActions({
	institution,
	institutions,
	onCreate,
	pending,
	rewardAccounts,
}: {
	institution: FinancialInstitution | null;
	institutions: FinancialInstitution[];
	onCreate: Parameters<typeof CreateFinancialAccountDialog>[0]["onCreate"];
	pending: boolean;
	rewardAccounts: Parameters<typeof CreateFinancialAccountDialog>[0]["rewardAccounts"];
}) {
	const [creating, setCreating] = useState(false);
	const [adjusting, setAdjusting] = useState(false);
	const [importing, setImporting] = useState(false);
	const [transferring, setTransferring] = useState(false);
	const [reviewingImportId, setReviewingImportId] = useState<string | null>(null);
	return (
		<>
			<ActionGroup className="absolute right-6 bottom-6 z-10">
				<FloatingActionMenu
					actions={[
						{ icon: LuPlus, label: "Adicionar conta", onClick: () => setCreating(true) },
						{ icon: LuScale, label: "Ajustar saldo", onClick: () => setAdjusting(true) },
						{ icon: LuFileUp, label: "Importar extrato", onClick: () => setImporting(true) },
						{ icon: LuSend, label: "Transferir contas", onClick: () => setTransferring(true) },
					]}
				/>
			</ActionGroup>
			<CreateFinancialAccountDialog
				contextual
				defaultInstitutionId={institution?.id ?? null}
				institutions={institutions}
				onCreate={onCreate}
				onOpenChange={setCreating}
				open={creating}
				pending={pending}
				rewardAccounts={rewardAccounts}
				showTrigger={false}
			/>
			<BalanceAdjustmentsDialog
				institutionId={institution?.id ?? null}
				onOpenChange={setAdjusting}
				open={adjusting}
			/>
			<AccountTransferDialog
				hideTrigger
				institutionId={institution?.id}
				onOpenChange={setTransferring}
				open={transferring}
			/>
			<ImportTransactionsDialog
				defaultInstitutionId={institution?.id}
				onImported={setReviewingImportId}
				onOpenChange={setImporting}
				open={importing}
			/>
			<TransactionImportReviewDialog
				importId={reviewingImportId}
				onOpenChange={nextOpen => !nextOpen && setReviewingImportId(null)}
				open={reviewingImportId !== null}
			/>
		</>
	);
}
