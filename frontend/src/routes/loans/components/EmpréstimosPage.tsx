import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { LuChartNoAxesCombined, LuPlus, LuScale } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { isReadOnly, ViewScopeSelect } from "@/components/sharing";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { FormSection } from "@/components/ui/FormSection";
import { PageHeader } from "@/components/ui/PageHeader";
import { QueryRefreshStatus } from "@/components/ui/QueryRefreshStatus";
import { Skeleton } from "@/components/ui/Skeleton";
import { useBackgroundModalRecovery } from "@/hooks/use-background-modal-recovery";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import { useUrlViewState } from "@/hooks/use-url-view-state";
import type { Loan } from "@/lib/api";
import { useModalRecoveryStore } from "@/lib/background-modal-actions";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { viewBoolean, viewString } from "@/lib/view-state";
import { LoanCard, LoanCreateDialog, LoanPaymentsDialog } from "@/routes/loans/components";
import { LoanContractDialog } from "./LoanContractDialog";
import { LoanContractEditor } from "./LoanContractEditor";
import { LoanDeleteDialog } from "./LoanDeleteDialog";
import type { LoanPaymentRecovery } from "./LoanPaymentsDialog";
const LoanPlannerDialog = lazy(() =>
	import("./LoanPlannerDialog").then(module => ({ default: module.LoanPlannerDialog })),
);

export function EmpréstimosPage() {
	const navigate = useNavigate();
	const identity = useCacheIdentity();
	const [plannerOpen, setPlannerOpen] = useUrlViewState("planner", false, viewBoolean);
	const [institution, setInstitution] = useUrlViewState("institution", "", viewString);
	const [createOpen, setCreateOpen] = useState(false);
	const [deleting, setDeleting] = useState<Loan | null>(null);
	const [recoveredCreate, setRecoveredCreate] = useState<Parameters<typeof dataService.loans.create>[0]>();
	const createPending = useModalRecoveryStore(state => !!state.pending[`${identity}:loan-create`]);
	useBackgroundModalRecovery<Parameters<typeof dataService.loans.create>[0]>("loan-create", entry => {
		setRecoveredCreate(entry.payload);
		setCreateOpen(true);
	});
	const [selectedId, setSelectedId] = useUrlModalSelection("loan");
	const setSelected = (loan: Loan | null) => setSelectedId(loan?.id ?? null);
	const [recoveredPayment, setRecoveredPayment] = useState<LoanPaymentRecovery>();
	useBackgroundModalRecovery<LoanPaymentRecovery>("loan-payment", entry => {
		setRecoveredPayment(entry.payload);
		setSelected(entry.payload.loan);
	});
	const [recoveredHistory, setRecoveredHistory] = useState<{
		paidDate: string;
		amortization: Loan["amortization"];
	}>();
	useBackgroundModalRecovery<{ loan: Loan; paidDate: string; amortization: Loan["amortization"] }>(
		"loan-history",
		entry => {
			setRecoveredHistory(entry.payload);
			setSelected(entry.payload.loan);
		},
	);
	const [paid, setPaid] = useUrlViewState("paid", false, viewBoolean);
	const loans = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.loans.getAll(),
		queryKey: queryKeys.loans.list(identity!),
	});
	const selected = loans.data?.find(loan => loan.id === selectedId);
	const remaining = (loan: Loan) => loan.remainingInstallments ?? loan.totalInstallments;
	const items =
		loans.data
			?.filter(loan => !institution || loan.institutionId === institution)
			.filter(loan => (paid ? remaining(loan) === 0 : remaining(loan) > 0))
			.toSorted((a, b) => a.lender.localeCompare(b.lender, "pt-BR")) ?? [];
	const activeFilters = [
		institution ? loans.data?.find(loan => loan.institutionId === institution)?.lender : undefined,
		paid ? "Quitados" : undefined,
	].filter(Boolean);
	return (
		<div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8">
			<PageHeader
				actions={[
					{
						disabled: createPending,
						icon: LuPlus,
						label: "Adicionar empréstimo",
						onClick: () => setCreateOpen(true),
						variant: "default",
					},
					{
						icon: LuChartNoAxesCombined,
						label: "Planejar antecipações",
						onClick: () => setPlannerOpen(true),
						variant: "outline",
					},
					{
						icon: LuScale,
						label: "Comparar ofertas",
						onClick: () =>
							void navigate({ search: { from: "loans" }, to: "/tools/loan-comparison" }),
						variant: "outline",
					},
				]}
				backTo="/more"
				controls={<ViewScopeSelect />}
				description="Acompanhe empréstimos, financiamentos e suas parcelas."
				title="Empréstimos"
			/>
			{!loans.isPending && !(loans.isError && loans.data === undefined) && (
				<div className="space-y-1">
					<p className="text-muted-foreground text-sm">Restante</p>
					<div className="text-3xl font-bold">
						<PreferredMoneyAmount
							values={(loans.data ?? [])
								.filter(loan => !institution || loan.institutionId === institution)
								.filter(loan => remaining(loan) > 0)
								.map(loan => ({
									amount: loan.remainingTotal ?? remaining(loan) * loan.installmentAmount,
									currency: loan.currency ?? "BRL",
								}))}
						/>
					</div>
				</div>
			)}
			<FormSection
				summary={activeFilters.length ? activeFilters.join(" · ") : undefined}
				title="Filtros"
			>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<CustomSelect
						className="min-w-0"
						label="Instituição"
						onValueChange={setInstitution}
						options={[
							{ label: "Todas as instituições", special: true, value: "" },
							...[
								...new Map(
									(loans.data ?? [])
										.filter(row => row.institutionId)
										.map(row => [row.institutionId!, row.lender]),
								).entries(),
							].map(([value, label]) => ({ label, value })),
						]}
						placeholder="Todas as instituições"
						searchable
						value={institution}
					/>
					<CustomSelect
						className="min-w-0"
						label="Situação"
						onValueChange={value => setPaid(value === "paid")}
						options={[
							{ label: "Ativos", value: "active" },
							{ label: "Quitados", value: "paid" },
						]}
						placeholder="Situação"
						sortOptions={false}
						value={paid ? "paid" : "active"}
					/>
				</div>
			</FormSection>
			<QueryRefreshStatus
				error={loans.isError && loans.data !== undefined}
				onRetry={() => loans.refetch()}
				pending={loans.isFetching && !loans.isPending}
			/>
			{loans.isPending ? (
				<div className="grid gap-4 sm:grid-cols-2">
					{Array.from({ length: 4 }, (_, i) => (
						<Skeleton className="h-60" key={i} />
					))}
				</div>
			) : loans.isError && loans.data === undefined ? (
				<div role="alert">
					<p>Falha ao carregar empréstimos.</p>
					<ActionGroup>
						<Button
							className="mt-2 cursor-pointer"
							onClick={() => void loans.refetch()}
							variant="outline"
						>
							Tentar novamente
						</Button>
					</ActionGroup>
				</div>
			) : items.length ? (
				<div className="grid gap-4 sm:grid-cols-2">
					{items.map(loan => (
						<LoanCard
							isPaid={paid}
							key={loan.id}
							loan={loan}
							onDelete={isReadOnly(loan) ? undefined : () => setDeleting(loan)}
							onPayments={
								isReadOnly(loan) && loan.needsPaymentReview
									? undefined
									: () => setSelected(loan)
							}
						/>
					))}
				</div>
			) : (
				<p>{paid ? "Nenhum empréstimo quitado." : "Nenhum empréstimo ativo."}</p>
			)}
			<LoanDeleteDialog loan={deleting} onClose={() => setDeleting(null)} />
			{plannerOpen && (
				<Suspense fallback={null}>
					<LoanPlannerDialog onClose={() => setPlannerOpen(false)} />
				</Suspense>
			)}
			{createOpen && !recoveredCreate && <LoanContractEditor onClose={() => setCreateOpen(false)} />}
			{createOpen && recoveredCreate && (
				<LoanCreateDialog
					initialDraft={recoveredCreate}
					onClose={() => {
						setCreateOpen(false);
						setRecoveredCreate(undefined);
					}}
				/>
			)}
			{selected && !selected.needsPaymentReview && (
				<LoanContractDialog loan={selected} loanId={selected.id} onClose={() => setSelected(null)} />
			)}
			{selected?.needsPaymentReview && (
				<LoanPaymentsDialog
					initialHistory={recoveredHistory}
					loan={loans.data?.find(loan => loan.id === selected.id) ?? selected}
					onClose={() => {
						setSelected(null);
						setRecoveredPayment(undefined);
						setRecoveredHistory(undefined);
					}}
					recovery={recoveredPayment}
				/>
			)}
		</div>
	);
}
