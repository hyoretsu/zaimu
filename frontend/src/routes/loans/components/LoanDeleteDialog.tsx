import { useQueryClient } from "@tanstack/react-query";
import { LuTrash2 } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import type { Loan } from "@/lib/api";
import { runBackgroundModalAction } from "@/lib/background-modal-actions";
import { dataService } from "@/lib/dataService";

export function LoanDeleteDialog({ loan, onClose }: { loan: Loan | null; onClose: () => void }) {
	const client = useQueryClient();
	const remove = () => {
		if (!loan) return;
		runBackgroundModalAction({
			cache: { client, operations: ["loan"] },
			close: onClose,
			conflictKey: `loan:${loan.id}:delete`,
			conflictKeys: [`loan:${loan.id}:settlement`],
			failureMessage: "Não foi possível excluir o empréstimo.",
			loadingMessage: "Excluindo empréstimo...",
			recovery: { entityId: loan.id, kind: "loan-delete", payload: { loan } },
			run: () => dataService.loans.delete(loan.id),
			successMessage: "Empréstimo excluído.",
		});
	};
	return (
		<Dialog modal onOpenChange={open => !open && onClose()} open={loan !== null}>
			<DialogContent showCloseButton={false}>
				<DialogHeader>
					<DialogTitle>Excluir empréstimo?</DialogTitle>
					<DialogDescription>
						{loan?.lender ? `${loan.lender}: ` : ""}o contrato, suas parcelas e o histórico serão
						removidos e deixam de contar em Restante, previsões e no planejador. Renegociações e
						portabilidades ligadas a ele também são excluídas. Lançamentos de pagamento já feitos
						nas contas são mantidos. Esta ação não pode ser desfeita.
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button className="cursor-pointer" onClick={onClose} variant="outline">
						Cancelar
					</Button>
					<Button
						className="bg-destructive text-destructive-foreground hover:bg-destructive/80 cursor-pointer"
						onClick={remove}
					>
						<LuTrash2 /> Excluir empréstimo
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
