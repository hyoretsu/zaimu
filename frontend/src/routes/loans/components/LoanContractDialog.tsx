import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	activeLoanVersion,
	type LoanSimulationInput,
	outstandingLoanSchedule,
} from "@zaimu/finance/loan-contract";
import { useState } from "react";
import { LuArrowRightLeft, LuFastForward, LuPencil, LuUndo2 } from "react-icons/lu";
import { isReadOnly, type Ownable } from "@/components/sharing";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { FloatingActionMenu } from "@/components/ui/FloatingActionMenu";
import { FormSection } from "@/components/ui/FormSection";
import { Skeleton } from "@/components/ui/Skeleton";
import { loanContractService } from "@/lib/loan-contract-service";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { showToast } from "@/stores";
import { formatCurrency } from "./loan-format";
import { LoanContractEditor } from "./LoanContractEditor";
import { LoanInstallmentRow } from "./LoanInstallmentRow";
import { LoanOperationForm } from "./LoanOperationForm";
import { LoanPortabilityEditor } from "./LoanPortabilityEditor";
export function LoanContractDialog({
	loanId,
	onClose,
	initial,
	loan,
}: {
	/** Ownership of the loan; `access === "VIEW"` turns the dialog read-only. */
	loan?: Ownable;
	loanId: string;
	onClose: () => void;
	initial?: { input: LoanSimulationInput; accountId: string };
}) {
	const identity = useCacheIdentity();
	const client = useQueryClient();
	const [edit, setEdit] = useState(false);
	const [operating, setOperating] = useState(!!initial);
	const [restructure, setRestructure] = useState<"RENEGOTIATE" | "PORTABILITY" | undefined>();
	const [reversing, setReversing] = useState(false);
	const book = useQuery({
		enabled: !!identity,
		queryFn: () => loanContractService.get(loanId),
		queryKey: [...queryKeys.loans.all(identity!), "contract", loanId],
	});
	const refresh = async () => {
		await client.invalidateQueries({ queryKey: queryKeys.loans.all(identity!) });
		await client.invalidateQueries({ queryKey: queryKeys.accounts.all(identity!) });
		await client.invalidateQueries({ queryKey: ["identity", identity, "dashboard"] });
	};
	const readOnly = isReadOnly(loan);
	const version = book.data ? activeLoanVersion(book.data) : null;
	const rows = book.data ? outstandingLoanSchedule(book.data) : [];
	return (
		<>
			<Dialog
				modal
				onOpenChange={open => {
					if (!open) onClose();
				}}
				open
				url={initial ? undefined : { clear: ["loan"], parameter: "loan", value: loanId }}
			>
				<DialogContent className="flex flex-col sm:max-w-3xl">
					<DialogHeader>
						<DialogTitle>Contrato do empréstimo</DialogTitle>
						<DialogDescription>Parcelas, pagamentos e antecipações.</DialogDescription>
					</DialogHeader>
					<DialogBody className={readOnly ? undefined : "pb-16"}>
						{book.isPending ? (
							<div className="space-y-4">
								<Skeleton className="h-28" />
								<Skeleton className="h-64" />
							</div>
						) : book.isError ? (
							<div role="alert">
								<p>
									Não foi possível carregar contrato. Revise históricos legados pendentes
									antes de operar.
								</p>
								<Button onClick={() => void book.refetch()} variant="outline">
									Tentar novamente
								</Button>
							</div>
						) : book.data && version ? (
							<div className="space-y-4">
								<p>
									{version.terms.amortization} | {version.terms.totalInstallments} parcelas
								</p>
								{!book.data.institutionId && (
									<p className="text-muted-foreground">
										Credor legado preservado. Associe instituição em Editar contrato.
									</p>
								)}
								<FormSection summary={`${rows.length} parcelas pendentes`} title="Cronograma">
									{rows.map(row => (
										<LoanInstallmentRow
											currency={version.terms.currency}
											key={row.id}
											row={row}
										/>
									))}
								</FormSection>
								<FormSection
									summary={`${book.data.receipts.length} registros`}
									title="Histórico de pagamentos"
								>
									{book.data.receipts.map(row => (
										<div
											className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"
											key={row.id}
										>
											<span>
												{row.date} -{" "}
												{row.kind === "REVERSAL"
													? "Estorno"
													: row.kind === "REFINANCE"
														? "Refinanciamento"
														: row.kind === "ADVANCE"
															? "Antecipação"
															: row.kind === "PAYOFF"
																? "Quitação"
																: "Pagamento"}
											</span>
											<strong>
												{formatCurrency(row.amount, version.terms.currency)}
											</strong>
											{!readOnly &&
												book.data!.versions.at(-1)?.receiptId === row.id &&
												!book.data!.receipts.some(
													receipt => receipt.reversesId === row.id,
												) &&
												row.kind !== "REVERSAL" &&
												row.kind !== "REFINANCE" && (
													<Button
														disabled={reversing}
														onClick={async () => {
															setReversing(true);
															try {
																await loanContractService.reverse(
																	loanId,
																	row.id,
																	book.data!.revision,
																);
																await refresh();
																showToast("Pagamento estornado", "positive");
															} catch {
																showToast(
																	"Não foi possível estornar. Atualize contrato antes de tentar novamente.",
																	"negative",
																);
															} finally {
																setReversing(false);
															}
														}}
														variant="outline"
													>
														<LuUndo2 />
														Estornar
													</Button>
												)}
										</div>
									))}
								</FormSection>
							</div>
						) : null}
					</DialogBody>
					{!readOnly && book.data && version && (
						<ActionGroup className="absolute right-6 bottom-6 z-10">
							<FloatingActionMenu
								actions={[
									...(rows.length > 0
										? [
												{
													icon: LuFastForward,
													label: "Antecipar ou pagar",
													onClick: () => setOperating(true),
												},
											]
										: []),
									...(rows.length > 0
										? [
												{
													icon: LuArrowRightLeft,
													label: "Renegociar",
													onClick: () => setRestructure("RENEGOTIATE"),
												},
												{
													icon: LuArrowRightLeft,
													label: "Portabilidade",
													onClick: () => setRestructure("PORTABILITY"),
												},
											]
										: []),
									{
										icon: LuPencil,
										label: "Editar contrato",
										onClick: () => setEdit(true),
									},
								]}
							/>
						</ActionGroup>
					)}
				</DialogContent>
			</Dialog>
			{!readOnly && operating && book.data && (
				<Dialog modal onOpenChange={open => !open && setOperating(false)} open>
					<DialogContent className="flex flex-col sm:max-w-2xl">
						<DialogHeader>
							<DialogTitle>Antecipar ou pagar</DialogTitle>
							<DialogDescription>
								Pague um valor, antecipe parcelas ou quite o contrato.
							</DialogDescription>
						</DialogHeader>
						<DialogBody>
							<LoanOperationForm
								book={book.data}
								initial={initial}
								key={book.data.revision}
								onChanged={async () => {
									await refresh();
									setOperating(false);
								}}
								owner={loan}
							/>
						</DialogBody>
					</DialogContent>
				</Dialog>
			)}
			{restructure === "PORTABILITY" && book.data && (
				<LoanPortabilityEditor book={book.data} onClose={() => setRestructure(undefined)} />
			)}
			{(edit || restructure === "RENEGOTIATE") && book.data && (
				<LoanContractEditor
					book={book.data}
					onClose={() => {
						setEdit(false);
						setRestructure(undefined);
					}}
					restructure={restructure}
				/>
			)}
		</>
	);
}
