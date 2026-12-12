import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { shiftMonths } from "@zaimu/finance/financial-indicators";
import { type LoanContractTerms, validateLoanTerms } from "@zaimu/finance/loan-contract";
import { roundMoney } from "@zaimu/finance/money";
import { useState } from "react";
import { useOwnerLabel } from "@/components/sharing";
import { StorePicker } from "@/components/stores";
import { TagPicker } from "@/components/tags";
import { FormField } from "@/components/ui/FormField";
import { PercentageField } from "@/components/ui/PercentageField";
import { TimeField } from "@/components/ui/TimeField";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { dataService } from "@/lib/dataService";
import { getCurrentLocalTime, getLocalDateKey } from "@/lib/date";
import {
	compareFinancialAccountsByDisplayName,
	getFinancialAccountDisplayName,
} from "@/lib/financial-account";
import { loanContractService } from "@/lib/loan-contract-service";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { toast } from "@/lib/toast";
import { useCurrencyStore } from "@/stores/currency";
import { formatAmount } from "./amount-format";
import { AmountBox } from "./AmountBox";
import { CurrencyMenu } from "./CurrencyMenu";
import { DateTile } from "./DateTile";
import { flowHint, FlowLayout, useFlowSteps } from "./FlowLayout";
import { FlowSummary } from "./FlowSummary";
import { InstallmentStepper } from "./InstallmentStepper";
import { OptionPicker } from "./OptionPicker";

/**
 * Purchase financed by a store's own credit line (e.g. Shopee SParcelado). It is stored as a loan whose total is
 * the sum of the installments; interest and CET do not matter, only the final value and the installment count.
 */
export function LoanPurchaseFlow({
	onDiscard,
	onSaved,
}: {
	onDiscard: () => void;
	onSaved: (title: string, summary: string) => void;
}) {
	const identity = useCacheIdentity();
	const queryClient = useQueryClient();
	const flow = useFlowSteps();
	const ownerLabel = useOwnerLabel();
	const defaultCurrency = useCurrencyStore(state => state.currency);
	const institutionsQuery = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.financialInstitutions.getAll(),
		queryKey: ["identity", identity, "loan-institutions"],
	});
	const accountsQuery = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const [institutionId, setInstitutionId] = useState("");
	const [amount, setAmount] = useState("");
	const [currency, setCurrency] = useState<string | null>(null);
	const [installments, setInstallments] = useState(1);
	const [date, setDate] = useState(getLocalDateKey);
	const [firstDueDate, setFirstDueDate] = useState<string | null>(null);
	const [time, setTime] = useState(getCurrentLocalTime);
	const [description, setDescription] = useDebouncedInput("", () => undefined);
	const [storeName, setStoreName] = useState("");
	const [tags, setTags] = useState<string[]>([]);
	const [cashbackAccountId, setCashbackAccountId] = useState("");
	const [cashbackRate, setCashbackRate] = useState("");
	const [tried, setTried] = useState(false);

	const institutions = institutionsQuery.data ?? [];
	const institution = institutions.find(row => row.id === institutionId);
	const currencyCode = currency ?? defaultCurrency;
	const total = Number(amount || 0);
	// Unless the person picks one, the first installment is due a month after the purchase.
	const dueDate = firstDueDate ?? shiftMonths(date, 1);
	const rate = Number(cashbackRate || 0);
	const cashbackAccounts = (accountsQuery.data ?? [])
		.filter(row => row.type === "REWARDS" && row.rewardsAccount?.kind === "CASHBACK")
		.toSorted(compareFinancialAccountsByDisplayName);
	const cashbackPending = Boolean(cashbackAccountId) !== rate > 0;

	const requirements: [string, boolean][] = [
		["instituição", Boolean(institution)],
		["valor", total > 0],
		...(cashbackPending ? ([["cashback", false]] as [string, boolean][]) : []),
	];
	const missing = requirements.filter(([, ok]) => !ok).map(([name]) => name);
	const canSave = missing.length === 0;
	const baseReady = Boolean(institution) && total > 0;
	const summary = baseReady
		? `${institution?.name} · ${formatAmount(amount, currencyCode)} em ${installments}x`
		: "Obrigatórios ainda não preenchidos";
	const steps = [
		{ done: baseReady, label: "Compra", required: true },
		{
			done: Boolean(description.trim() || storeName || tags.length || cashbackAccountId),
			label: "Detalhes",
			required: false,
		},
	];

	const save = useMutation({
		mutationFn: async () => {
			const terms: LoanContractTerms = {
				amortization: "PRICE",
				charges: [],
				currency: currencyCode,
				discount: "PRESENT_VALUE",
				firstDueDate: dueDate,
				graceInterest: "PAY",
				graceMonths: 0,
				lateFinePercent: 0,
				lateMonthlyPercent: 0,
				principalAmount: roundMoney(total, currencyCode),
				rate: { fixedPeriod: "MONTHLY", fixedRate: 0 },
				startDate: date,
				totalInstallments: installments,
			};
			validateLoanTerms(terms);
			await loanContractService.create({
				...(cashbackAccountId && rate > 0 ? { cashbackAccountId, cashbackRate: rate } : {}),
				...(description.trim() ? { description: description.trim() } : {}),
				institutionId,
				...(storeName.trim() ? { storeName: storeName.trim() } : {}),
				...(tags.length ? { tags } : {}),
				terms,
				...(time ? { time } : {}),
			});
		},
		onError: error => {
			toast.error(error.message || "Não foi possível salvar a compra.", {
				action: { label: "Tentar novamente", onClick: () => save.mutate() },
			});
		},
		onSuccess: async () => {
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: queryKeys.loans.all(identity!) }),
				queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all(identity!) }),
				queryClient.invalidateQueries({ queryKey: queryKeys.debts.all(identity!) }),
			]);
			onSaved("Compra salva", summary);
		},
	});

	const submit = () => {
		if (save.isPending) return;
		if (!canSave) {
			setTried(true);
			flow.go(!baseReady ? 1 : 2);
			return;
		}
		save.mutate();
	};
	const required = (ok: boolean, message = "Obrigatório") => (tried && !ok ? message : null);
	const installmentNote =
		installments === 1
			? "Sem parcelamento"
			: total > 0
				? `${installments}x de ${formatAmount(String(roundMoney(total / installments, currencyCode)), currencyCode)}`
				: `${installments} parcelas`;

	const stepOne = (
		<>
			<OptionPicker
				error={required(Boolean(institution), "Escolha a instituição")}
				id="loan-purchase-institution"
				label="Instituição"
				loadError={institutionsQuery.isError}
				loading={institutionsQuery.isPending}
				onRetry={() => void institutionsQuery.refetch()}
				onValueChange={setInstitutionId}
				options={institutions.map(row => ({
					avatar: {
						initial: row.name.slice(0, 1).toUpperCase(),
						logoUrl: row.logoUrl ?? undefined,
					},
					keywords: row.aliases ?? [],
					label: row.name,
					value: row.id,
				}))}
				placeholder="Ex: Shopee"
				required
				searchable
				value={institutionId}
			/>
			<AmountBox
				assetCode={currencyCode}
				currency={
					<CurrencyMenu
						allowCrypto={false}
						label="Moeda do empréstimo"
						onValueChange={setCurrency}
						value={currencyCode}
					/>
				}
				error={required(total > 0, "Informe o total das parcelas")}
				id="loan-purchase-amount"
				label="Total das parcelas"
				onValueChange={value => {
					setAmount(value);
					if (value && currency === null) setCurrency(currencyCode);
				}}
				value={amount}
			/>
			<div className="grid min-w-0 grid-cols-2 gap-2.5">
				<InstallmentStepper
					note={installmentNote}
					onValueChange={setInstallments}
					value={installments}
				/>
				<DateTile
					id="loan-purchase-date"
					label="Data da compra"
					onValueChange={setDate}
					value={date}
				/>
			</div>
			<DateTile
				id="loan-purchase-first-due"
				label="Primeiro vencimento"
				onValueChange={setFirstDueDate}
				value={dueDate}
			/>
		</>
	);

	const stepTwo = (
		<>
			<FlowSummary ready={baseReady} text={summary} />
			<FormField
				autoComplete="off"
				id="loan-purchase-description"
				label="Descrição"
				name="loan-purchase-description"
				onChange={event => setDescription(event.currentTarget.value)}
				placeholder="Ex: Fone de ouvido"
				type="text"
				value={description}
			/>
			<div className="grid min-w-0 gap-2.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
				<StorePicker appearance="flow" onValueChange={setStoreName} value={storeName} />
				<TimeField
					id="loan-purchase-time"
					label="Horário"
					name="loan-purchase-time"
					onValueChange={setTime}
					placeholder="14:30"
					value={time}
				/>
			</div>
			<TagPicker
				aiContext={{ currency: currencyCode, description, merchant: storeName }}
				appearance="flow"
				onValueChange={setTags}
				value={tags}
			/>
			<div className="grid min-w-0 gap-2.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
				<OptionPicker
					error={required(!cashbackPending, "Informe conta e taxa")}
					id="loan-purchase-cashback-account"
					label="Conta de cashback"
					loading={accountsQuery.isPending}
					onValueChange={setCashbackAccountId}
					options={[
						{
							avatar: { dashed: true, initial: "–" },
							label: "Sem cashback",
							special: true,
							value: "",
						},
						...cashbackAccounts.map(row => ({
							avatar: {
								initial: getFinancialAccountDisplayName(row).slice(0, 1).toUpperCase(),
							},
							label: ownerLabel(getFinancialAccountDisplayName(row), row),
							value: row.id,
						})),
					]}
					placeholder="Sem cashback"
					searchable
					value={cashbackAccountId}
				/>
				<PercentageField
					id="loan-purchase-cashback-rate"
					label="Cashback"
					onValueChange={setCashbackRate}
					placeholder="6,00%"
					value={cashbackRate}
				/>
			</div>
			<p className="text-xs text-[#a3a3b4]">
				O cashback é calculado sobre o total das parcelas e não muda se você quitar por menos.
			</p>
		</>
	);

	return (
		<FlowLayout
			canSave={canSave}
			flow={flow}
			hint={flowHint(missing, flow.step, steps.length)}
			nextLabels={["Mais detalhes"]}
			onDiscard={onDiscard}
			onSubmit={submit}
			pending={save.isPending}
			saveLabel="Salvar compra"
			steps={steps}
		>
			{flow.step === 1 ? stepOne : stepTwo}
		</FlowLayout>
	);
}
