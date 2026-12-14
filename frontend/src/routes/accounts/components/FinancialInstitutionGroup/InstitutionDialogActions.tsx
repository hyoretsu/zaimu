import { useState } from "react";
import { LuFileUp, LuPlus, LuScale, LuSend } from "react-icons/lu";
import { AccountTransferDialog } from "@/components/account-transfers";
import { ImportTransactionsDialog, TransactionImportReviewDialog } from "@/components/transaction-imports";
import { Button } from "@/components/ui/Button";
import { GlassDialogFooter } from "@/components/ui/GlassDialog";
import type { FinancialInstitution } from "@/lib/api";
import { cn } from "@/lib/utils";
import { BalanceAdjustmentsDialog } from "../BalanceAdjustmentsDialog";
import { CreateFinancialAccountDialog } from "../CreateFinancialAccountDialog";

/** Footer of an institution's accounts dialog: create, adjust, transfer and import, scoped to that institution. */
export function InstitutionDialogActions({
	institution,
	institutions,
	mobile,
	onCreate,
	pending,
	rewardAccounts,
}: {
	institution: FinancialInstitution | null;
	institutions: FinancialInstitution[];
	mobile: boolean;
	onCreate: Parameters<typeof CreateFinancialAccountDialog>[0]["onCreate"];
	pending: boolean;
	rewardAccounts: Parameters<typeof CreateFinancialAccountDialog>[0]["rewardAccounts"];
}) {
	const [creating, setCreating] = useState(false);
	const [adjusting, setAdjusting] = useState(false);
	const [importing, setImporting] = useState(false);
	const [transferring, setTransferring] = useState(false);
	const [reviewingImportId, setReviewingImportId] = useState<string | null>(null);
	const size = cn("h-10", mobile ? "flex-[1_1_40%] text-[13px]" : "text-[13.5px]");
	return (
		<>
			<GlassDialogFooter className={cn("justify-start gap-2", mobile && "px-3.5")}>
				<Button className={size} onClick={() => setCreating(true)} size="xl">
					<LuPlus aria-hidden="true" strokeWidth={2.4} /> Adicionar conta
				</Button>
				<Button className={size} onClick={() => setAdjusting(true)} size="xl" variant="outline">
					<LuScale aria-hidden="true" /> Ajustar saldo
				</Button>
				<Button className={size} onClick={() => setTransferring(true)} size="xl" variant="outline">
					<LuSend aria-hidden="true" /> Transferir contas
				</Button>
				<Button className={size} onClick={() => setImporting(true)} size="xl" variant="outline">
					<LuFileUp aria-hidden="true" /> Importar extrato
				</Button>
			</GlassDialogFooter>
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
