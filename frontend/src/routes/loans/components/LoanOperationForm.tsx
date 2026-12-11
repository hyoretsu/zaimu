import { useQuery } from "@tanstack/react-query";
import {
	activeLoanVersion,
	type LoanContractBook,
	type LoanSimulation,
	type LoanSimulationInput,
	outstandingLoanSchedule,
} from "@zaimu/finance/loan-contract";
import { useRef, useState } from "react";
import { LuCalculator, LuCheck } from "react-icons/lu";
import { sameOwnerRows, useOwnerLabel, writableRows } from "@/components/sharing";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateField } from "@/components/ui/DateField";
import { FormFieldRow } from "@/components/ui/FormFieldRow";
import { FormSection } from "@/components/ui/FormSection";
import { MoneyField } from "@/components/ui/MoneyField";
import { NumericField } from "@/components/ui/NumericField";
import { Skeleton } from "@/components/ui/Skeleton";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { primaryCurrency } from "@/lib/account-assets";
import { dataService } from "@/lib/dataService";
import { getLocalDateKey } from "@/lib/date";
import { loanContractService } from "@/lib/loan-contract-service";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { showToast } from "@/stores";
import { submittedNumber } from "./loan-contract-form";
import { formatCurrency } from "./loan-format";
import { LoanInstallmentRow } from "./LoanInstallmentRow";
type Operation = "AMOUNT" | "FRONT" | "BACK" | "SELECTED" | "PAYOFF";

export function LoanOperationForm({
	book,
	onChanged,
	initial,
	owner,
}: {
	book: LoanContractBook;
	/** The loan's ownership, to offer only accounts of the same owner. */
	owner?: object;
	onChanged: () => Promise<void>;
	initial?: { input: LoanSimulationInput; accountId: string };
}) {
	const identity = useCacheIdentity();
	const formRef = useRef<HTMLFormElement>(null);
	const { terms } = activeLoanVersion(book);
	const rows = outstandingLoanSchedule(book);
	const manual = terms.amortization === "MANUAL";
	const initialMode = initial?.input.mode;
	const [mode, setMode] = useState<Operation>(
		!initialMode || initialMode === "REDUCE_TERM" || initialMode === "REDUCE_PAYMENT"
			? "AMOUNT"
			: initialMode,
	);
	const [effect, setEffect] = useState<"REDUCE_TERM" | "REDUCE_PAYMENT">(
		initialMode === "REDUCE_PAYMENT" ? "REDUCE_PAYMENT" : "REDUCE_TERM",
	);
	// Manual schedules cannot be re-amortized, so a value is recorded as a plain payment.
	const direct = mode === "AMOUNT" && manual;
	const [date, setDate] = useState(initial?.input.date ?? getLocalDateKey());
	const [count, setCount] = useState(String(initial?.input.count ?? 1));
	const [amount, setAmount] = useState(initial?.input.amount ? String(initial.input.amount) : "");
	const [quote, setQuote] = useState("");
	const [accountId, setAccountId] = useState(initial?.accountId ?? "");
	const [actual, setActual] = useState("");
	const [selected, setSelected] = useState<string[]>(initial?.input.installmentIds ?? []);
	const [preview, setPreview] = useState<LoanSimulation | null>(null);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState("");
	const ownerLabel = useOwnerLabel();
	const accounts = useQuery({
		enabled: !!identity,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const account = accounts.data?.find(row => row.id === accountId);
	const invalidate = () => setPreview(null);
	const run = async (execute = false) => {
		if (!formRef.current || pending) return;
		setError("");
		try {
			const form = formRef.current;
			const entered = submittedNumber(form, "operation-amount", Number(amount));
			const quantity = submittedNumber(form, "operation-count", Number(count));
			const quoted = submittedNumber(form, "operation-quote", Number(quote));
			const booking = {
				accountAmount:
					actual !== "" ? submittedNumber(form, "operation-actual", Number(actual)) : null,
				accountId: accountId || null,
				id: crypto.randomUUID(),
			};
			if (accountId && primaryCurrency(account) !== terms.currency && booking.accountAmount === null)
				throw new Error("Informe débito efetivo na moeda da conta");
			setPending(true);
			if (direct) {
				await loanContractService.pay(book.loanId, {
					amount: entered,
					booking,
					date,
					expectedRevision: book.revision,
				});
				await onChanged();
				setAmount("");
				showToast("Pagamento registrado", "positive");
			} else if (execute && preview) {
				await loanContractService.execute(book.loanId, preview, booking);
				setPreview(null);
				await onChanged();
				showToast("Antecipação registrada", "positive");
			} else
				setPreview(
					await loanContractService.simulate(book.loanId, {
						amount: entered > 0 ? entered : undefined,
						count: quantity,
						date,
						installmentIds: selected,
						mode: mode === "AMOUNT" ? effect : mode,
						quotedAmount: quoted > 0 ? quoted : undefined,
					}),
				);
		} catch (error) {
			setError(
				error instanceof Error && !/https?:|Request failed/i.test(error.message)
					? error.message
					: "Não foi possível concluir. Atualize o contrato antes de tentar novamente.",
			);
		} finally {
			setPending(false);
		}
	};
	return (
		<form
			className="space-y-4"
			onSubmit={event => {
				event.preventDefault();
				void run();
			}}
			ref={formRef}
		>
			<FormFieldRow>
				<CustomSelect
					label="Operação"
					onValueChange={v => {
						setMode(v as Operation);
						invalidate();
					}}
					options={[
						{ label: manual ? "Pagar um valor" : "Antecipar um valor", value: "AMOUNT" },
						{ label: "Antecipar primeiras parcelas", value: "FRONT" },
						{ label: "Antecipar últimas parcelas", value: "BACK" },
						{ label: "Escolher parcelas", value: "SELECTED" },
						{ label: "Todas as parcelas (quitar)", value: "PAYOFF" },
					]}
					placeholder="Ex: Antecipar um valor"
					value={mode}
				/>
				<DateField
					id="operation-date"
					label="Data"
					name="operation-date"
					onValueChange={v => {
						setDate(v);
						invalidate();
					}}
					required
					value={date}
				/>
			</FormFieldRow>
			{mode === "AMOUNT" && (
				<MoneyField
					currencyCode={terms.currency}
					id="operation-amount"
					label={manual ? "Valor pago" : "Valor a antecipar"}
					onValueChange={v => {
						setAmount(v);
						invalidate();
					}}
					required
					value={amount}
				/>
			)}
			{mode === "AMOUNT" && !manual && (
				<CustomSelect
					label="Efeito no contrato"
					onValueChange={v => {
						setEffect(v as typeof effect);
						invalidate();
					}}
					options={[
						{ label: "Reduzir prazo", value: "REDUCE_TERM" },
						{ label: "Reduzir prestação", value: "REDUCE_PAYMENT" },
					]}
					placeholder="Ex: Reduzir prazo"
					value={effect}
				/>
			)}
			{(mode === "FRONT" || mode === "BACK") && (
				<NumericField
					decimalScale={0}
					id="operation-count"
					label="Quantidade de parcelas"
					onValueChange={v => {
						setCount(v);
						invalidate();
					}}
					placeholder="3"
					required
					value={count}
				/>
			)}
			{mode === "SELECTED" && (
				<FormSection
					defaultExpanded
					summary={`${selected.length} selecionadas`}
					title="Parcelas escolhidas"
				>
					{rows.map(row => (
						<LoanInstallmentRow
							currency={terms.currency}
							key={row.id}
							onSelect={checked => {
								setSelected(old =>
									checked ? [...old, row.id] : old.filter(id => id !== row.id),
								);
								invalidate();
							}}
							row={row}
							selected={selected.includes(row.id)}
						/>
					))}
				</FormSection>
			)}
			{!direct && (
				<MoneyField
					currencyCode={terms.currency}
					id="operation-quote"
					label="Valor confirmado pelo credor"
					onValueChange={v => {
						setQuote(v);
						invalidate();
					}}
					value={quote}
				/>
			)}
			{accounts.isPending ? (
				<Skeleton className="h-20" />
			) : accounts.isError ? (
				<p role="alert">
					Falha ao carregar contas.{" "}
					<Button onClick={() => void accounts.refetch()} type="button" variant="outline">
						Tentar novamente
					</Button>
				</p>
			) : (
				<CustomSelect
					label="Conta de pagamento"
					onValueChange={v => {
						setAccountId(v);
						setActual("");
					}}
					options={[
						{ label: "Sem conta específica", special: true, value: "" },
						...sameOwnerRows(writableRows(accounts.data ?? []), owner)
							.filter(row => ["CASH", "CHECKING", "SAVINGS", "INVESTMENT"].includes(row.type))
							.map(row => ({
								label: ownerLabel(`${row.name} (${primaryCurrency(row) ?? "BRL"})`, row),
								value: row.id,
							})),
					]}
					placeholder="Ex: Conta corrente"
					searchable
					value={accountId}
				/>
			)}{" "}
			{account && (
				<MoneyField
					currencyCode={primaryCurrency(account) ?? "BRL"}
					id="operation-actual"
					label="Débito efetivo na conta"
					onValueChange={setActual}
					required={(primaryCurrency(account) ?? "BRL") !== terms.currency}
					value={actual}
				/>
			)}{" "}
			{preview && (
				<div className="bg-muted/30 space-y-2 rounded-xl border p-4">
					<p>
						Desembolso: <strong>{formatCurrency(preview.amount, terms.currency)}</strong>
					</p>
					<p>Economia contratual: {formatCurrency(preview.interestSaved, terms.currency)}</p>
					<p>Saldo previsto após operação: {formatCurrency(preview.afterTotal, terms.currency)}</p>
					<p>Último vencimento: {preview.afterMaturity}</p>
					<p className="text-muted-foreground text-xs">
						Estimativa contratual. Confirme valor efetivo do credor. Planejador compara impacto
						nos saldos e rendimentos.
					</p>
				</div>
			)}
			{error && (
				<p className="text-destructive" role="alert">
					{error}
				</p>
			)}
			{pending && (
				<p className="flex items-center gap-2" role="status">
					<CatSpinner size={20} />
					Processando operação...
				</p>
			)}
			<ActionGroup>
				<Button
					disabled={pending || accounts.isPending || accounts.isError || !rows.length}
					type="submit"
					variant="outline"
				>
					{direct ? <LuCheck /> : <LuCalculator />}
					{direct ? "Registrar pagamento" : "Simular"}
				</Button>
				{preview && (
					<Button
						disabled={pending || !(Number(quote) > 0)}
						onClick={() => void run(true)}
						type="button"
					>
						<LuCheck />
						Registrar antecipação
					</Button>
				)}
			</ActionGroup>
		</form>
	);
}
