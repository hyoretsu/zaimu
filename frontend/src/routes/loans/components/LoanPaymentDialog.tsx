import { useQuery } from "@tanstack/react-query";
import { roundMoney } from "@zaimu/finance/money";
import { useState } from "react";
import { LuCopy } from "react-icons/lu";
import { sameOwnerRows, useOwnerLabel, writableRows } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateField } from "@/components/ui/DateField";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { MoneyField } from "@/components/ui/MoneyField";
import { Skeleton } from "@/components/ui/Skeleton";
import { primaryCurrency } from "@/lib/account-assets";
import type { LoanPayment } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import { getLocalDateKey } from "@/lib/date";
import { readCurrencyRate } from "@/lib/financial-history";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { showToast } from "@/stores";
import { formatCurrency } from "./loan-format";

export interface LoanPaymentInput {
	expectedPaymentId?: string;
	paidDate: string;
	financialAccountId?: string;
	accountAmount?: number;
}
export interface LoanPaymentDraft {
	accountId: string;
	amount: string;
	paidDate: string;
}
export function LoanPaymentDialog({
	loanId,
	owner,
	payment,
	advanceType,
	initialDate,
	initialDraft,
	onSave,
	onClose,
}: {
	initialDate?: string;
	initialDraft?: LoanPaymentDraft;
	loanId: string;
	/** The loan's ownership, to offer only accounts of the same owner. */
	owner?: object;
	payment?: LoanPayment;
	advanceType?: "FRONT" | "BACK";
	onSave: (input: LoanPaymentInput, draft: LoanPaymentDraft) => void;
	onClose: () => void;
}) {
	const identity = useCacheIdentity();
	const [paidDate, setPaidDate] = useState(
		() => initialDraft?.paidDate ?? initialDate ?? getLocalDateKey(),
	);
	const [accountId, setAccountId] = useState(initialDraft?.accountId ?? "");
	const [amount, setAmount] = useState(initialDraft?.amount ?? "");
	const ownerLabel = useOwnerLabel();
	const accounts = useQuery({
		enabled: !!identity,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const next = useQuery({
		enabled: !!identity && !payment,
		queryFn: () => dataService.loans.getNextPayment(loanId, advanceType ?? "FRONT"),
		queryKey: [...queryKeys.loans.all(identity!), "next", loanId, advanceType],
	});
	const row = payment ?? next.data;
	const account = accounts.data?.find(row => row.id === accountId);
	const currency = primaryCurrency(account) ?? "BRL";
	const source = row?.currency ?? "BRL";
	const rate = useQuery({
		enabled: !!identity && !!row && !!account && source !== currency,
		queryFn: () => readCurrencyRate(paidDate, source, currency),
		queryKey: ["identity", identity, "loan-rate", paidDate, source, currency],
	});
	const suggestion =
		row && account && (source === currency || rate.data)
			? roundMoney(row.totalPaid * (source === currency ? 1 : rate.data!.rate), currency)
			: null;
	const loading = accounts.isPending || (!payment && next.isPending);
	return (
		<Dialog
			modal
			onOpenChange={open => {
				if (!open) onClose();
			}}
			open
		>
			<DialogContent className="flex flex-col sm:max-w-md">
				<DialogHeader>
					<DialogTitle>{advanceType ? "Antecipar parcela" : "Pagar parcela"}</DialogTitle>
					<DialogDescription>Confirme data, conta e débito efetivo.</DialogDescription>
				</DialogHeader>
				<DialogBody>
					<div>
						<div className="space-y-4 pr-3">
							{loading ? (
								<>
									<Skeleton className="h-16" />
									<Skeleton className="h-40" />
								</>
							) : accounts.isError || (!payment && next.isError) ? (
								<p role="alert">Falha ao carregar pagamento.</p>
							) : !row ? (
								<p>Nenhuma parcela pendente.</p>
							) : (
								<>
									<p>
										Parcela {row.installmentNumber}:{" "}
										{formatCurrency(row.totalPaid, source)}
									</p>
									<DateField
										id="loan-payment-date"
										label="Data do pagamento"
										name="paidDate"
										onValueChange={setPaidDate}
										required
										value={paidDate}
									/>
									<CustomSelect
										label="Conta de pagamento"
										onValueChange={value => {
											setAccountId(value);
											setAmount("");
										}}
										options={[
											{ label: "Sem conta específica", special: true, value: "" },
											...sameOwnerRows(writableRows(accounts.data ?? []), owner)
												.filter(account =>
													["CHECKING", "CASH", "SAVINGS", "INVESTMENT"].includes(
														account.type,
													),
												)
												.map(account => ({
													label: ownerLabel(
														`${account.name} (${primaryCurrency(account) ?? "BRL"})`,
														account,
													),
													value: account.id,
												})),
										]}
										placeholder="Ex: Conta em USD"
										searchable
										value={accountId}
									/>
									{account && (
										<>
											<MoneyField
												currencyCode={currency}
												id="loan-actual-debit"
												label="Débito efetivo"
												onValueChange={setAmount}
												value={amount}
											/>
											{source !== currency && rate.isPending ? (
												<Skeleton className="h-8" />
											) : suggestion !== null ? (
												<div className="flex flex-wrap items-center justify-end gap-2">
													<p className="text-muted-foreground text-sm">
														Sugestão diária:{" "}
														{formatCurrency(suggestion, currency)}
													</p>
													<Button
														onClick={() => {
															setAmount(String(suggestion));
															showToast("Sugestão copiada", "info");
														}}
														size="sm"
														type="button"
														variant="outline"
													>
														<LuCopy />
														Usar sugestão
													</Button>
												</div>
											) : (
												<p className="text-muted-foreground text-sm">
													Cotação indisponível. Informe débito efetivo.
												</p>
											)}
											<p className="text-muted-foreground text-xs">
												Valor informado prevalece sobre cotação diária e permanece
												registrado.
											</p>
										</>
									)}
								</>
							)}
						</div>
					</div>
				</DialogBody>
				<DialogFooter>
					<Button onClick={onClose} type="button" variant="outline">
						Descartar
					</Button>
					<Button
						disabled={
							loading ||
							!row ||
							accounts.isError ||
							!paidDate ||
							(!!account && amount === "" && suggestion === null)
						}
						onClick={() => {
							if (!row) return;
							onSave(
								{
									accountAmount: accountId && amount !== "" ? Number(amount) : undefined,
									expectedPaymentId: row.id,
									financialAccountId: accountId || undefined,
									paidDate,
								},
								{ accountId, amount, paidDate },
							);
						}}
						type="button"
					>
						Salvar
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
