import { useQuery, useQueryClient } from "@tanstack/react-query";
import { shiftMonths } from "@zaimu/finance/financial-indicators";
import { resolveInstitutionCardRules } from "@zaimu/finance/institution-card-rules";
import {
	activeLoanVersion,
	type LoanContractBook,
	type LoanContractTerms,
	outstandingLoanSchedule,
	validateLoanTerms,
} from "@zaimu/finance/loan-contract";
import { useState } from "react";
import { DebtPersonPicker } from "@/components/debts";
import { CreateForField, ownerKey, rowsOwnedBy, useOwnerLabel } from "@/components/sharing";
import { StorePicker } from "@/components/stores";
import { TagPicker } from "@/components/tags";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { FormFieldRow } from "@/components/ui/FormFieldRow";
import { FormSection } from "@/components/ui/FormSection";
import { MoneyField } from "@/components/ui/MoneyField";
import { PercentageField } from "@/components/ui/PercentageField";
import { Skeleton } from "@/components/ui/Skeleton";
import { TimeField } from "@/components/ui/TimeField";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { primaryCurrency } from "@/lib/account-assets";
import { dataService } from "@/lib/dataService";
import { formatLocalDate, getLocalDateKey } from "@/lib/date";
import {
	compareFinancialAccountsByDisplayName,
	getFinancialAccountDisplayName,
} from "@/lib/financial-account";
import { loanContractService } from "@/lib/loan-contract-service";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { showToast } from "@/stores";
import { useAuthStore } from "@/stores/auth";
import { useCurrencyStore } from "@/stores/currency";
import { submittedLoanTerms, submittedNumber } from "./loan-contract-form";
import { formatCurrency } from "./loan-format";
import { LoanContractFields } from "./LoanContractFields";
export function LoanContractEditor({
	book,
	initialTerms,
	onClose,
	payoffEstimate,
	restructure,
}: {
	book?: LoanContractBook;
	/** Prefills a new contract, e.g. from a compared offer. */
	initialTerms?: LoanContractTerms;
	onClose: () => void;
	/** Estimated payoff of the current contract; prefills the settlement and the new principal. */
	payoffEstimate?: number;
	restructure?: "RENEGOTIATE" | "PORTABILITY";
}) {
	const identity = useCacheIdentity();
	const client = useQueryClient();
	const currency = useCurrencyStore(s => s.currency);
	const [draft, setDraft] = useState<LoanContractTerms>(() =>
		book
			? {
					...structuredClone(activeLoanVersion(book).terms),
					// A restructure replaces the contract, so one-off charges were already settled; plain edits keep them.
					charges: restructure
						? activeLoanVersion(book).terms.charges.filter(row => row.recurring)
						: activeLoanVersion(book).terms.charges,
					firstDueDate: outstandingLoanSchedule(book)[0]?.dueDate ?? getLocalDateKey(),
					graceMonths: 0,
					// Without payments the stored principal excludes financed charges, which the schedule adds itself.
					principalAmount:
						restructure && payoffEstimate
							? payoffEstimate
							: restructure || book.receipts.length
								? outstandingLoanSchedule(book).reduce((sum, row) => sum + row.principal, 0)
								: activeLoanVersion(book).terms.principalAmount,
					startDate: restructure ? getLocalDateKey() : activeLoanVersion(book).terms.startDate,
					totalInstallments: Math.max(1, outstandingLoanSchedule(book).length),
				}
			: initialTerms
				? structuredClone(initialTerms)
				: {
						amortization: "PRICE",
						charges: [],
						currency,
						discount: "PRESENT_VALUE",
						firstDueDate: shiftMonths(getLocalDateKey(), 1),
						graceInterest: "PAY",
						graceMonths: 0,
						lateFinePercent: 0,
						lateMonthlyPercent: 0,
						principalAmount: 0,
						rate: { fixedPeriod: "MONTHLY", fixedRate: 0 },
						startDate: getLocalDateKey(),
						totalInstallments: 12,
					},
	);
	const [institutionId, setInstitutionId] = useState(book?.institutionId ?? "");
	const [ownerId, setOwnerId] = useState("");
	const [disbursementAccountId, setDisbursementAccountId] = useState("");
	// Store-financed purchase (e.g. Shopee SParcelado): all optional, creation only.
	const [storeName, setStoreName] = useState("");
	const [purchaseTime, setPurchaseTime] = useState("");
	const [tags, setTags] = useState<string[]>([]);
	const [cashbackAccountId, setCashbackAccountId] = useState("");
	const [cashbackRate, setCashbackRate] = useState("");
	// Payroll deduction (consignado): undefined = untouched, "" = none.
	// Person who owes the contract cost: undefined = untouched, "" = none.
	const [debtPersonChoice, setDebtPersonChoice] = useState<string | undefined>();
	const [recurrenceChoice, setRecurrenceChoice] = useState<string | undefined>();
	// Linking posts the payments the salary already covered, by default.
	// New links backfill by default; an existing link only re-runs it on request (it is idempotent).
	const [backfillChoice, setBackfillChoice] = useState<boolean | undefined>();
	const [settlement, setSettlement] = useState(payoffEstimate ? String(payoffEstimate) : "");
	const [pending, setPending] = useState(false);
	const [error, setError] = useState("");
	const institutions = useQuery({
		enabled: !!identity,
		queryFn: () => dataService.financialInstitutions.getAll(),
		queryKey: ["identity", identity, "loan-institutions"],
	});
	const lenderInstitution = institutions.data?.find(row => row.id === institutionId);
	// A known lender dictates how its loans count interest and move due dates; the contract only asks when unknown.
	const lenderLoanRules = lenderInstitution
		? resolveInstitutionCardRules(lenderInstitution, lenderInstitution.cardRulesProfiles).loan
		: null;
	const effectiveDraft = lenderLoanRules ? { ...draft, ...lenderLoanRules } : draft;
	const payrollEnabled = !!identity && !restructure && !useAuthStore.getState().isGuestMode;
	const recurrences = useQuery({
		enabled: payrollEnabled,
		queryFn: () => dataService.recurrences.getAll(),
		queryKey: queryKeys.recurring.all(identity!),
	});
	const loans = useQuery({
		enabled: payrollEnabled && !!book,
		queryFn: () => dataService.loans.getAll(),
		queryKey: queryKeys.loans.list(identity!),
	});
	const bookOwnerId = book ? (loans.data?.find(row => row.id === book.loanId)?.ownerId ?? "") : "";
	const debtOwnerId = book ? bookOwnerId : ownerId;
	const currentDebtPersonId = book
		? (loans.data?.find(row => row.id === book.loanId)?.debtPersonId ?? "")
		: "";
	const debtPersonId = debtPersonChoice ?? currentDebtPersonId;
	const currentLoan = book ? loans.data?.find(row => row.id === book.loanId) : undefined;
	const currentStore = currentLoan?.storeName ?? "";
	const currentTime = currentLoan?.time?.slice(0, 5) ?? "";
	const currentTags = currentLoan?.tags ?? [];
	// Edit mode: undefined = untouched, so the saved value shows until the person changes it.
	const [storeChoice, setStoreChoice] = useState<string | undefined>();
	const [timeChoice, setTimeChoice] = useState<string | undefined>();
	const [tagsChoice, setTagsChoice] = useState<string[] | undefined>();
	const shownStore = book ? (storeChoice ?? currentStore) : storeName;
	const shownTime = book ? (timeChoice ?? currentTime) : purchaseTime;
	const shownTags = book ? (tagsChoice ?? currentTags) : tags;
	const purchaseChanged = storeChoice !== undefined || timeChoice !== undefined || tagsChoice !== undefined;
	const currentRecurrenceId = book
		? (loans.data?.find(row => row.id === book.loanId)?.recurrenceId ?? "")
		: "";
	const recurrenceId = recurrenceChoice ?? currentRecurrenceId;
	const linkChanged = recurrenceId !== currentRecurrenceId;
	const backfill = backfillChoice ?? linkChanged;
	const transactions = useQuery({
		enabled: !!identity && !book,
		queryFn: () => dataService.transactions.getAll(),
		queryKey: [...queryKeys.loans.all(identity!), "available-disbursements"],
	});
	const ownerLabel = useOwnerLabel();
	const accounts = useQuery({
		enabled: !!identity && !book,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	return (
		<Dialog
			modal
			onOpenChange={open => {
				if (!open && !pending) onClose();
			}}
			open
		>
			<DialogContent className="flex flex-col sm:max-w-3xl">
				<DialogHeader>
					<DialogTitle>
						{restructure === "PORTABILITY"
							? "Portabilidade"
							: restructure
								? "Renegociar empréstimo"
								: book
									? "Editar contrato"
									: "Novo empréstimo"}
					</DialogTitle>
					<DialogDescription>
						Condições contratuais e instituição financeira. Histórico realizado permanece
						preservado.
					</DialogDescription>
				</DialogHeader>
				<form
					className="flex min-h-0 flex-1 flex-col gap-6"
					onSubmit={async event => {
						event.preventDefault();
						if (pending) return;
						setError("");
						try {
							let backfilled: number | undefined;
							const terms = submittedLoanTerms(event.currentTarget, effectiveDraft);
							validateLoanTerms(terms);
							if (!institutionId) throw new Error("Selecione instituição financeira");
							setPending(true);
							if (book && restructure)
								await loanContractService.restructure(book.loanId, {
									expectedRevision: book.revision,
									institutionId,
									kind: restructure,
									settlementAmount: submittedNumber(
										event.currentTarget,
										"loan-settlement",
										Number(settlement),
									),
									terms,
								});
							else if (book) {
								await loanContractService.update(book.loanId, {
									expectedRevision: book.revision,
									institutionId,
									terms,
								});
								if (payrollEnabled && purchaseChanged)
									await loanContractService.setPurchase(book.loanId, {
										storeName: shownStore || null,
										tags: shownTags,
										time: shownTime || null,
									});
								if (payrollEnabled && debtPersonId !== currentDebtPersonId)
									await loanContractService.setDebtPerson(
										book.loanId,
										debtPersonId || null,
									);
								if (payrollEnabled && (linkChanged || (recurrenceId && backfill)))
									backfilled = (
										await loanContractService.setRecurrence(
											book.loanId,
											recurrenceId || null,
											backfill,
										)
									).backfilled;
							} else {
								const created = await loanContractService.create({
									disbursementAccountId:
										disbursementAccountId && !disbursementAccountId.startsWith("link:")
											? disbursementAccountId
											: undefined,
									disbursementTransactionId: disbursementAccountId.startsWith("link:")
										? disbursementAccountId.slice(5)
										: undefined,
									institutionId,
									...(ownerId ? { ownerId } : {}),
									...(storeName ? { storeName } : {}),
									...(purchaseTime ? { time: purchaseTime } : {}),
									...(tags.length ? { tags } : {}),
									...(cashbackAccountId && Number(cashbackRate) > 0
										? { cashbackAccountId, cashbackRate: Number(cashbackRate) }
										: {}),
									terms,
								});
								if (payrollEnabled && debtPersonId)
									await loanContractService.setDebtPerson(created.loanId, debtPersonId);
								if (payrollEnabled && recurrenceId)
									backfilled = (
										await loanContractService.setRecurrence(
											created.loanId,
											recurrenceId,
											backfill,
										)
									).backfilled;
							}
							await client.invalidateQueries({ queryKey: queryKeys.loans.all(identity!) });
							await client.invalidateQueries({ queryKey: queryKeys.accounts.all(identity!) });
							await client.invalidateQueries({ queryKey: queryKeys.debts.all(identity!) });
							showToast(
								backfilled === undefined || !backfill
									? "Contrato salvo"
									: backfilled
										? `Contrato salvo; ${backfilled} ${backfilled === 1 ? "pagamento anterior lançado" : "pagamentos anteriores lançados"}`
										: "Contrato salvo; nenhum pagamento anterior a lançar",
								"positive",
							);
							onClose();
						} catch (error) {
							setError(error instanceof Error ? error.message : "Falha ao salvar contrato");
						} finally {
							setPending(false);
						}
					}}
				>
					<DialogBody>
						<div className="space-y-4">
							{!book && (
								<CreateForField
									disabled={pending}
									kind="LOAN"
									onValueChange={value => {
										setOwnerId(value);
										setDebtPersonChoice(undefined);
										setDisbursementAccountId("");
									}}
									value={ownerId}
								/>
							)}
							<FormFieldRow>
								{institutions.isPending ? (
									<Skeleton className="h-20" />
								) : institutions.isError ? (
									<p role="alert">
										Falha ao carregar instituições.{" "}
										<Button
											onClick={() => void institutions.refetch()}
											type="button"
											variant="outline"
										>
											Tentar novamente
										</Button>
									</p>
								) : (
									<CustomSelect
										label="Instituição financeira"
										onValueChange={setInstitutionId}
										options={(institutions.data ?? []).map(row => ({
											label: row.name,
											value: row.id,
										}))}
										placeholder="Ex: Banco do Brasil"
										required
										searchable
										value={institutionId}
									/>
								)}
								{!book &&
									(accounts.isPending ? (
										<Skeleton className="h-20" />
									) : (
										<CustomSelect
											label="Recebimento"
											onValueChange={setDisbursementAccountId}
											options={[
												{ label: "Não registrar", special: true, value: "" },
												...rowsOwnedBy(accounts.data ?? [], ownerId)
													.filter(
														row =>
															["CASH", "CHECKING"].includes(row.type) &&
															(primaryCurrency(row) ?? "BRL") ===
																draft.currency,
													)
													.toSorted(compareFinancialAccountsByDisplayName)
													.map(row => ({
														label: ownerLabel(
															getFinancialAccountDisplayName(row),
															row,
														),
														value: row.id,
													})),
												...(transactions.data ?? [])
													.filter(
														row =>
															ownerKey(row) === ownerId &&
															row.type === "INCOME" &&
															(row.currency ?? "BRL") === draft.currency &&
															row.amount === draft.principalAmount,
													)
													.map(row => ({
														label: `Vincular recebimento de ${formatLocalDate(row.date)} - ${row.description ?? "Recebimento"}`,
														value: `link:${row.id}`,
													})),
											]}
											placeholder="Ex: Conta corrente"
											searchable
											value={disbursementAccountId}
										/>
									))}
							</FormFieldRow>
							{payrollEnabled &&
								(recurrences.isPending || (!!book && loans.isPending) ? (
									<Skeleton className="h-20" />
								) : (
									<div className="space-y-1">
										<CustomSelect
											label="Desconto em folha (recorrência de entrada)"
											onValueChange={setRecurrenceChoice}
											options={[
												{
													label: "Sem desconto automático",
													special: true,
													value: "",
												},
												...(recurrences.data ?? [])
													.filter(
														row =>
															row.movement === "INCOME" &&
															row.isActive &&
															!!row.destinationFinancialAccountId,
													)
													.map(row => ({
														label: `${row.name} - ${formatCurrency(row.amount, row.currency ?? "BRL")}`,
														value: row.id,
													})),
											]}
											placeholder="Ex: Salário"
											searchable
											value={recurrenceId}
										/>
										{recurrenceId && (
											<CheckboxField
												checkboxProps={{
													checked: backfill,
													id: "loan-backfill",
													onCheckedChange: checked =>
														setBackfillChoice(checked === true),
												}}
											>
												{linkChanged
													? "Lançar pagamentos anteriores (uma parcela por entrada passada)"
													: "Lançar pagamentos anteriores pendentes"}
											</CheckboxField>
										)}
										<p className="text-muted-foreground text-xs">
											A cada entrada da recorrência, a próxima parcela é paga na conta
											que a recebe.
										</p>
									</div>
								))}
							{payrollEnabled &&
								(book && loans.isPending ? (
									<Skeleton className="h-16" />
								) : (
									<div className="space-y-1">
										<DebtPersonPicker
											label="Dívida de (pessoa que paga este empréstimo)"
											noneLabel="Sem vínculo com dívidas"
											onValueChange={setDebtPersonChoice}
											ownerId={debtOwnerId || undefined}
											value={debtPersonId}
										/>
										<p className="text-muted-foreground text-xs">
											O total do contrato, com juros, vira dívida da pessoa e acompanha
											antecipações e quitações automaticamente.
										</p>
									</div>
								))}
							{!restructure && !useAuthStore.getState().isGuestMode && (
								<FormSection
									summary={shownStore || "Loja, horário, tags e cashback"}
									title="Compra financiada (opcional)"
								>
									<StorePicker
										onValueChange={book ? setStoreChoice : setStoreName}
										value={shownStore}
									/>
									<FormFieldRow>
										<TimeField
											id="loan-time"
											label="Horário"
											onValueChange={book ? setTimeChoice : setPurchaseTime}
											value={shownTime}
										/>
										<TagPicker
											onValueChange={book ? setTagsChoice : setTags}
											value={shownTags}
										/>
									</FormFieldRow>
									{!book && (
										<FormFieldRow>
											<CustomSelect
												label="Conta de cashback"
												onValueChange={setCashbackAccountId}
												options={[
													{ label: "Sem cashback", special: true, value: "" },
													...rowsOwnedBy(accounts.data ?? [], ownerId)
														.filter(
															row =>
																row.type === "REWARDS" &&
																row.rewardsAccount?.kind === "CASHBACK",
														)
														.toSorted(compareFinancialAccountsByDisplayName)
														.map(row => ({
															label: ownerLabel(
																getFinancialAccountDisplayName(row),
																row,
															),
															value: row.id,
														})),
												]}
												placeholder="Ex: Cashback Shopee"
												searchable
												value={cashbackAccountId}
											/>
											<PercentageField
												id="loan-cashback-rate"
												label="Cashback"
												onValueChange={setCashbackRate}
												placeholder="6,00%"
												value={cashbackRate}
											/>
										</FormFieldRow>
									)}
									<p className="text-muted-foreground text-xs">
										{book
											? "O cashback é definido na contratação e não pode ser alterado."
											: "O cashback é calculado sobre o total das parcelas e não muda se você quitar por menos. Com dívida vinculada, ele é abatido do valor devido."}
									</p>
								</FormSection>
							)}
							{restructure && (
								<MoneyField
									currencyCode={draft.currency}
									id="loan-settlement"
									label="Valor de liquidação confirmado pela instituição"
									onValueChange={setSettlement}
									required
									value={settlement}
								/>
							)}
							<LoanContractFields
								hideCounting={!!lenderLoanRules}
								onChange={setDraft}
								value={effectiveDraft}
							/>
							{pending && (
								<p className="flex items-center gap-2" role="status">
									<CatSpinner size={20} />
									Salvando contrato...
								</p>
							)}
						</div>
					</DialogBody>
					{error && (
						<p
							className="border-destructive/40 bg-destructive/10 text-destructive mx-6 rounded-xl border px-4 py-3 text-sm font-medium"
							role="alert"
						>
							{error}
						</p>
					)}
					<DialogFooter>
						<Button disabled={pending} onClick={onClose} type="button" variant="outline">
							Descartar
						</Button>
						<Button
							disabled={pending || institutions.isPending || institutions.isError}
							type="submit"
						>
							Salvar
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
