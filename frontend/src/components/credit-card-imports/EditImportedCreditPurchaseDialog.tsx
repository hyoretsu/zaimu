import { withoutImportedAnticipation } from "@zaimu/finance/imported-anticipation";
import { roundMoney } from "@zaimu/finance/money";
import { useEffect, useRef, useState } from "react";
import { PurchaseFormLayout } from "@/components/credit-card-purchases";
import { CurrencySelect, FinancialFeeFields } from "@/components/currency";
import { DebtSplitEditor } from "@/components/debts";
import { ImportDialog, ImportDialogContent } from "@/components/imports";
import type { PendingImportRecurrence } from "@/components/recurrences/AssociateImportedRecurrenceDialog";
import { StorePicker } from "@/components/stores";
import { TagPicker } from "@/components/tags";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { DateField } from "@/components/ui/DateField";
import {
	DialogBody,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { FormFieldRow } from "@/components/ui/FormFieldRow";
import { MoneyField } from "@/components/ui/MoneyField";
import { TimeField } from "@/components/ui/TimeField";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import type { CreditCardImportItem } from "@/lib/api";
import type { dataService } from "@/lib/dataService";
import { calculateDebtSplit, debtSplitToInput } from "@/lib/debt-split";
import { cleanFinancedDescription, getFinancedOperation } from "@/lib/financing-source-reference";
import { showToast } from "@/stores";
import { ImportedTaxPurchaseSelect } from "./ImportedTaxPurchaseSelect";

const noTags: string[] = [];

const sameTags = (a: readonly string[], b: readonly string[]) =>
	a.length === b.length && a.every(tag => b.includes(tag));

export function EditImportedCreditPurchaseDialog({
	currencyCode,
	importId,
	initialData,
	ownerId,
	item,
	onOpenChange,
	onSubmit,
	open,
	pending,
	recurrence,
}: {
	currencyCode: string;
	importId: string;
	ownerId?: string;
	initialData?: Parameters<typeof dataService.creditCardImports.updateItem>[2];
	item: CreditCardImportItem | null;
	onOpenChange: (open: boolean) => void;
	onSubmit: (data: Parameters<typeof dataService.creditCardImports.updateItem>[2]) => void;
	open: boolean;
	pending: boolean;
	/** Recurrence chosen for the item: it fills the name, store and tags the user has not edited. */
	recurrence?: PendingImportRecurrence;
}) {
	const [description, setDescription] = useDebouncedInput("", () => undefined);
	const [installments, setInstallments] = useDebouncedInput("1", () => undefined);
	const [debtSplit, setDebtSplit] = useState(() => debtSplitToInput());
	const fieldsRef = useRef<HTMLDivElement>(null);
	const [taxes, setTaxes] = useState<{ name: string; amount: number }[]>([]);
	const [taxPurchaseItemId, setTaxPurchaseItemId] = useState("");
	const [isStatementCharge, setIsStatementCharge] = useState(false);
	const [isDebt, setIsDebt] = useState(false);
	const [purchaseDate, setPurchaseDate] = useState("");
	const [storeName, setStoreName] = useState("");
	const [tags, setTags] = useState<string[]>([]);
	const [totalAmount, setTotalAmount] = useState("");
	const [time, setTime] = useState("");
	const [statementDate, setStatementDate] = useState("");
	const [dueDate, setDueDate] = useState("");
	const [purchaseCurrency, setPurchaseCurrency] = useState(currencyCode);
	const [originalAmount, setOriginalAmount] = useState("");
	const edited = item?.editedFields;
	const recurrenceName = recurrence && !edited?.includes("description") ? recurrence.name : undefined;
	const recurrenceStore =
		recurrence && !edited?.includes("storeName") ? (recurrence.preview.storeName ?? "") : undefined;
	const recurrenceTags =
		recurrence && !edited?.includes("tags") ? (recurrence.preview.tags ?? noTags) : undefined;
	useEffect(() => {
		if (!item || !open) return;
		const initialDescription =
			initialData?.description ??
			recurrenceName ??
			getFinancedOperation(item.description)?.merchant ??
			withoutImportedAnticipation(cleanFinancedDescription(item.description));
		const initialStore = (initialData?.storeName ?? recurrenceStore ?? item.storeName ?? "").trim();
		// A description equal to the store is the backend fallback for a cleared one: show it empty.
		setDescription(initialStore && initialDescription.trim() === initialStore ? "" : initialDescription);
		setInstallments(String(initialData?.installments ?? item.installments));
		setDebtSplit(initialData?.debtSplit ?? debtSplitToInput(item.debtSplit));
		setIsDebt(
			!(initialData?.isStatementCharge ?? item.isStatementCharge) &&
				Boolean(initialData ? initialData.debtSplit : item.debtSplit),
		);
		const initialTaxes = initialData?.taxes ?? item.taxes ?? [];
		setTaxes(initialTaxes);
		setTaxPurchaseItemId(initialData?.taxPurchaseItemId ?? "");
		setIsStatementCharge(initialData?.isStatementCharge ?? item.isStatementCharge ?? false);
		setPurchaseDate(initialData?.purchaseDate ?? item.purchaseDate);
		setStoreName(initialData?.storeName ?? recurrenceStore ?? item.storeName ?? "");
		setTags(initialData?.tags ?? recurrenceTags ?? item.tags);
		// The reviewed total already contains the taxes; the form edits the amount without them.
		setTotalAmount(
			String(
				roundMoney(
					(initialData?.totalAmount ?? item.totalAmount) -
						initialTaxes.reduce((sum, tax) => sum + tax.amount, 0),
					currencyCode,
				),
			),
		);
		setTime(initialData?.time ?? item.time ?? "");
		setStatementDate(initialData?.statementDate ?? "");
		setDueDate(initialData?.dueDate ?? "");
		setPurchaseCurrency(initialData?.currency ?? item.currency ?? currencyCode);
		const initialOriginal = initialData?.originalAmount ?? item.originalAmount;
		setOriginalAmount(initialOriginal ? String(initialOriginal) : "");
	}, [
		currencyCode,
		initialData,
		item,
		open,
		recurrenceName,
		recurrenceStore,
		recurrenceTags,
		setDescription,
		setInstallments,
	]);
	if (!item) return null;
	const installmentCount = isStatementCharge ? 1 : Number.parseInt(installments, 10);
	const taxesTotal = isStatementCharge ? 0 : taxes.reduce((sum, tax) => sum + tax.amount, 0);
	const isForeignCurrency = purchaseCurrency !== currencyCode;
	const grossAmount = roundMoney(Number(totalAmount) + taxesTotal, currencyCode);
	const isValid =
		(!item.metadataMissing?.includes("calendar") || Boolean(statementDate && dueDate)) &&
		Number.isFinite(Number(totalAmount)) &&
		Number(totalAmount) > 0 &&
		taxes.every(tax => tax.name.trim() && Number.isFinite(tax.amount) && tax.amount > 0) &&
		Number.isInteger(installmentCount) &&
		installmentCount >= 1 &&
		installmentCount <= 48 &&
		(!isDebt || Boolean(calculateDebtSplit(grossAmount, debtSplit, currencyCode)));

	return (
		<ImportDialog onOpenChange={onOpenChange} open={open}>
			<ImportDialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Editar compra importada</DialogTitle>
					<DialogDescription>Alterações valem antes da criação das parcelas.</DialogDescription>
				</DialogHeader>
				<DialogBody>
					<div className="grid gap-5" ref={fieldsRef}>
						<PurchaseFormLayout
							amount={
								isForeignCurrency ? (
									<MoneyField
										currencyCode={purchaseCurrency}
										id="imported-purchase-original-amount"
										label="Valor total"
										onValueChange={setOriginalAmount}
										rawValueName="imported-purchase-raw-original-amount"
										value={originalAmount}
									/>
								) : (
									<MoneyField
										currencyCode={currencyCode}
										id="imported-purchase-total"
										label="Valor total"
										onValueChange={setTotalAmount}
										rawValueName="imported-purchase-raw-total"
										required
										value={totalAmount}
									/>
								)
							}
							charge={
								<CheckboxField
									checkboxProps={{
										checked: isStatementCharge,
										id: "imported-purchase-is-charge",
										onCheckedChange: checked => {
											setIsStatementCharge(checked === true);
											if (checked) {
												setTaxes([]);
												setTaxPurchaseItemId("");
											}
											if (checked) setIsDebt(false);
										},
									}}
								>
									Encargos da fatura (juros, multa ou tarifas)
								</CheckboxField>
							}
							currency={
								<CurrencySelect
									onValueChange={nextCurrency => {
										// Each amount stays with its own currency: the charged amount keeps the card's
										// currency, and the amount in the purchase currency starts empty.
										setPurchaseCurrency(nextCurrency);
										setOriginalAmount("");
									}}
									value={purchaseCurrency}
								/>
							}
							date={
								<DateField
									autoComplete="off"
									id="imported-purchase-date"
									label="Data da primeira parcela"
									name="imported-purchase-date"
									onValueChange={setPurchaseDate}
									required
									value={purchaseDate}
								/>
							}
							debt={
								<div className="grid gap-3 rounded-2xl border p-3">
									<CheckboxField
										checkboxProps={{
											checked: isDebt,
											disabled: isStatementCharge,
											id: "imported-purchase-is-debt",
											onCheckedChange: checked => setIsDebt(checked === true),
										}}
									>
										<span>Esta compra é de uma dívida</span>
									</CheckboxField>
									{isDebt ? (
										<DebtSplitEditor
											amount={grossAmount}
											currencyCode={currencyCode}
											onChange={setDebtSplit}
											ownerId={ownerId}
											value={debtSplit}
										/>
									) : null}
								</div>
							}
							description={
								<FormField
									autoComplete="off"
									id="imported-purchase-description"
									label="Descrição"
									name="imported-purchase-description"
									onChange={event => setDescription(event.currentTarget.value)}
									placeholder="Ex: Mercado Livre"
									type="text"
									value={description}
								/>
							}
							fees={
								isStatementCharge ? null : (
									<FinancialFeeFields
										baseAmount={totalAmount}
										currencyCode={currencyCode}
										fees={taxes.map(tax => ({ ...tax, type: "FIXED" as const }))}
										maxItems={20}
										onChange={fees =>
											setTaxes(
												fees.map(fee => ({
													amount: Number(fee.amount),
													name: fee.name,
												})),
											)
										}
									/>
								)
							}
							installments={
								<FormField
									autoComplete="off"
									disabled={isStatementCharge}
									id="imported-purchase-installments"
									inputMode="numeric"
									label="Total de parcelas"
									name="imported-purchase-installments"
									onChange={event =>
										setInstallments(
											event.currentTarget.value.replace(/\D/g, "").slice(0, 2),
										)
									}
									placeholder="12"
									required
									type="text"
									value={isStatementCharge ? "1" : installments}
								/>
							}
							notices={
								<>
									{item.metadataMissing?.length ? (
										<p className="text-destructive text-sm">
											Complete os campos obrigatórios para resolver os dados bancários
											incompletos.
										</p>
									) : null}
									{item.metadataMissing?.includes("currency") && (
										<p className="text-sm">
											O banco não informou a moeda original desta compra. Informe a
											moeda da compra e o valor original; o valor cobrado na fatura já
											está preenchido.
										</p>
									)}
									{item.metadataMissing?.includes("calendar") && (
										<FormFieldRow className="grid-cols-1 sm:grid-cols-2">
											<DateField
												id="imported-statement-date"
												label="Fechamento da fatura"
												name="imported-statement-date"
												onValueChange={setStatementDate}
												required
												value={statementDate}
											/>
											<DateField
												id="imported-due-date"
												label="Vencimento da fatura"
												name="imported-due-date"
												onValueChange={setDueDate}
												required
												value={dueDate}
											/>
										</FormFieldRow>
									)}
								</>
							}
							store={<StorePicker onValueChange={setStoreName} value={storeName} />}
							tags={
								<TagPicker
									aiContext={{ description, merchant: storeName }}
									onValueChange={setTags}
									value={tags}
								/>
							}
							targetAmount={
								isForeignCurrency ? (
									<div className="space-y-2">
										<MoneyField
											currencyCode={currencyCode}
											id="imported-purchase-total"
											label={`Valor convertido (${currencyCode})`}
											onValueChange={setTotalAmount}
											rawValueName="imported-purchase-raw-total"
											required
											value={totalAmount}
										/>
										<p className="text-muted-foreground text-xs">
											Valor cobrado na fatura, em {currencyCode}.
										</p>
									</div>
								) : null
							}
							taxes={
								!isStatementCharge &&
								item.installments === 1 &&
								item.installmentAmount > 0 &&
								!item.taxes?.length && (
									<ImportedTaxPurchaseSelect
										currencyCode={currencyCode}
										importId={importId}
										itemId={item.id}
										onChange={value => {
											setTaxPurchaseItemId(value);
											if (value) setIsStatementCharge(false);
										}}
										value={taxPurchaseItemId}
									/>
								)
							}
							time={
								<TimeField
									id="imported-purchase-time"
									label="Horário"
									name="imported-purchase-time"
									onValueChange={setTime}
									placeholder="14:30"
									value={time}
								/>
							}
						/>
					</div>
				</DialogBody>
				<DialogFooter>
					<Button className="cursor-pointer" onClick={() => onOpenChange(false)} variant="outline">
						Descartar
					</Button>
					<Button
						className="cursor-pointer disabled:cursor-not-allowed"
						disabled={!isValid || pending}
						onClick={() => {
							const submittedTaxes = taxes.map((tax, index) => ({
								amount: Number(
									fieldsRef.current?.querySelector<HTMLInputElement>(
										`input[name="fee-raw-${index}"]`,
									)?.value ?? tax.amount,
								),
								name:
									fieldsRef.current
										?.querySelector<HTMLInputElement>(`input[name="fee-name-${index}"]`)
										?.value.trim() ?? tax.name,
							}));
							const submittedBase = Number(
								fieldsRef.current?.querySelector<HTMLInputElement>(
									'input[name="imported-purchase-raw-total"]',
								)?.value ?? totalAmount,
							);
							if (!Number.isFinite(submittedBase) || submittedBase <= 0) {
								showToast("Informe o valor total da compra.", "negative");
								return;
							}
							if (
								!taxPurchaseItemId &&
								submittedTaxes.some(
									tax => !tax.name || !Number.isFinite(tax.amount) || tax.amount <= 0,
								)
							) {
								showToast("Informe taxas válidas com nome e valor positivo.", "negative");
								return;
							}
							const submittedTotal = roundMoney(
								submittedBase +
									(isStatementCharge
										? 0
										: submittedTaxes.reduce((sum, tax) => sum + tax.amount, 0)),
								currencyCode,
							);
							const submittedOriginal = isForeignCurrency
								? Number(
										fieldsRef.current?.querySelector<HTMLInputElement>(
											'input[name="imported-purchase-raw-original-amount"]',
										)?.value ?? originalAmount,
									)
								: 0;
							onSubmit({
								currency: purchaseCurrency,
								originalAmount: submittedOriginal > 0 ? submittedOriginal : null,
								taxes: isStatementCharge ? [] : submittedTaxes,
								...(taxPurchaseItemId && !isStatementCharge ? { taxPurchaseItemId } : {}),
								debtSplit: isDebt && !isStatementCharge ? debtSplit : null,
								// A value still equal to the recurrence's default is not an edit: omit it so the item keeps following the recurrence.
								...(description.trim() === recurrenceName
									? {}
									: { description: description.trim() }),
								installments: installmentCount,
								isStatementCharge,
								purchaseDate,
								...((storeName.trim() || "") === recurrenceStore
									? {}
									: { storeName: storeName.trim() || null }),
								...(recurrenceTags && sameTags(tags, recurrenceTags) ? {} : { tags }),
								time: time || null,
								totalAmount: submittedTotal,
								...(item.metadataMissing?.includes("calendar")
									? { dueDate, statementDate }
									: {}),
							});
						}}
					>
						{pending ? <CatSpinner size={20} /> : null}
						{pending ? "Salvando…" : "Salvar"}
					</Button>
				</DialogFooter>
			</ImportDialogContent>
		</ImportDialog>
	);
}
