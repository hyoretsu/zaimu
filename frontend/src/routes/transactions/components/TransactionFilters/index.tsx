import { useQuery } from "@tanstack/react-query";
import { memo, useState } from "react";
import {
	LuChevronDown,
	LuChevronUp,
	LuEye,
	LuLandmark,
	LuSearch,
	LuSlidersHorizontal,
	LuTag,
	LuWalletCards,
	LuX,
} from "react-icons/lu";
import { useAccountOptionLabel } from "@/components/sharing";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { formatDateRange } from "@/components/ui/DateRangePicker/date-range-label";
import { Label } from "@/components/ui/Label";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { Transaction } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import { compareFinancialAccountsByOptionLabel } from "@/lib/financial-account";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { cn } from "@/lib/utils";
import {
	countActiveTransactionFilters,
	initialTransactionFilters,
	type TransactionFilters as TransactionFiltersValue,
} from "../../-transaction-filters";
import { ActiveFilterChip } from "./ActiveFilterChip";
import { FilterField } from "./FilterField";

const typeOptions: { color?: string; label: string; value: TransactionFiltersValue["type"] }[] = [
	{ label: "Todos", value: "all" },
	{ color: "#34d399", label: "Entradas", value: "INCOME" },
	{ color: "#fb7185", label: "Saídas", value: "EXPENSE" },
	{ color: "#38bdf8", label: "Reembolsos", value: "REFUND" },
	{ color: "oklch(0.76 0.17 285)", label: "Transferências", value: "TRANSFER" },
];
const sourceOptions = [
	{ label: "Todas", value: "all" },
	{ label: "Conta", value: "FINANCIAL_ACCOUNT" },
	{ label: "Cartão de crédito", value: "CREDIT_CARD" },
];
const visibilityOptions = [
	{ label: "Todas", value: "all" },
	{ label: "Visíveis", value: "visible" },
	{ label: "Ocultas", value: "hidden" },
];

interface TransactionFiltersProps {
	filters: TransactionFiltersValue;
	onChange: (filters: TransactionFiltersValue) => void;
	onClear: () => void;
	transactions: Transaction[];
}

export const TransactionFilters = memo(function TransactionFilters({
	filters,
	onChange,
	onClear,
	transactions,
}: TransactionFiltersProps) {
	const isMobile = useMediaQuery("(max-width: 639px)");
	const identity = useCacheIdentity();
	const [accountsRequested, setAccountsRequested] = useState(false);
	const accountLabel = useAccountOptionLabel();
	const accountsQuery = useQuery({
		enabled: identity !== null && (accountsRequested || filters.accountId !== "all"),
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const [search, setSearch] = useDebouncedInput(filters.search, value =>
		onChange({ ...filters, search: value }),
	);
	const tags = new Set<string>();
	for (const transaction of transactions) {
		for (const tag of transaction.tags ?? []) tags.add(tag);
	}
	if (filters.tag !== "all") tags.add(filters.tag);
	const activeFilterCount = countActiveTransactionFilters(filters);
	const hasFilters = activeFilterCount > 0;
	const set = <Key extends keyof TransactionFiltersValue>(key: Key, value: TransactionFiltersValue[Key]) =>
		onChange({ ...filters, [key]: value });

	const [expanded, setExpanded] = useState(!isMobile);
	const detailCount = activeFilterCount - (filters.type === "all" ? 0 : 1) - (filters.search ? 1 : 0);
	const hasDate = Boolean(filters.dateRange.startDate || filters.dateRange.endDate);
	const selectedAccount = accountsQuery.data?.find(account => account.id === filters.accountId);
	const activeChips = [
		...(hasDate
			? [
					{
						label: "Data",
						reset: () => set("dateRange", {}),
						value: formatDateRange(filters.dateRange),
					},
				]
			: []),
		...(filters.source !== initialTransactionFilters.source
			? [
					{
						label: "Origem",
						reset: () => set("source", initialTransactionFilters.source),
						value: sourceOptions.find(option => option.value === filters.source)?.label ?? "",
					},
				]
			: []),
		...(filters.visibility !== initialTransactionFilters.visibility
			? [
					{
						label: "Visibilidade",
						reset: () => set("visibility", initialTransactionFilters.visibility),
						value:
							visibilityOptions.find(option => option.value === filters.visibility)?.label ??
							"",
					},
				]
			: []),
		...(filters.accountId !== initialTransactionFilters.accountId
			? [
					{
						label: "Conta",
						reset: () => set("accountId", initialTransactionFilters.accountId),
						value: selectedAccount ? accountLabel(selectedAccount) : "Conta selecionada",
					},
				]
			: []),
		...(filters.tag !== initialTransactionFilters.tag
			? [{ label: "Tag", reset: () => set("tag", initialTransactionFilters.tag), value: filters.tag }]
			: []),
	];

	const searchField = (
		<div className="relative min-w-0 flex-1 sm:flex-[1_1_280px]">
			<Label className="sr-only" htmlFor="transaction-search">
				Pesquisar transações
			</Label>
			<LuSearch
				aria-hidden="true"
				className="pointer-events-none absolute top-1/2 left-[13px] size-4 -translate-y-1/2 text-[#8b8b9e] sm:left-3.5"
			/>
			<input
				autoComplete="off"
				className="h-11 w-full min-w-0 rounded-xl border border-white/8 bg-black/18 pr-10 pl-[38px] text-sm text-[#f8f8fb] transition-colors outline-none placeholder:text-[#75758a] focus:border-[oklch(0.7_0.18_285/.6)] sm:h-[42px] sm:pl-10"
				id="transaction-search"
				name="transaction-search"
				onChange={event => setSearch(event.currentTarget.value)}
				placeholder="Descrição, valor, horário, data, dívida, conta..."
				type="text"
				value={search}
			/>
			{search ? (
				<button
					aria-label="Limpar pesquisa"
					className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#8b8b9e] transition-colors hover:bg-white/8 hover:text-[#f4f4f8]"
					onClick={() => setSearch("")}
					type="button"
				>
					<LuX aria-hidden="true" className="size-4" />
				</button>
			) : null}
		</div>
	);
	const typeGroup = (
		<fieldset className="m-0 inline-flex min-w-0 gap-0.5 rounded-[13px] border border-white/7 bg-black/18 p-[3px]">
			<legend className="sr-only">Tipo</legend>
			{typeOptions.map(option => {
				const active = filters.type === option.value;
				return (
					<button
						aria-pressed={active}
						className={cn(
							"flex h-9 cursor-pointer items-center gap-[7px] rounded-[10px] border px-3 text-[13px] font-semibold whitespace-nowrap transition-colors sm:h-[34px]",
							active
								? "border-white/14 bg-white/10 text-[#f4f4f8] shadow-[inset_0_1px_0_rgba(255,255,255,.12)]"
								: "border-transparent text-[#a3a3b4] hover:text-[#f4f4f8]",
						)}
						key={option.value}
						onClick={() => set("type", option.value)}
						type="button"
					>
						{option.color ? (
							<span
								aria-hidden="true"
								className="size-[7px] rounded-full"
								style={{ background: option.color }}
							/>
						) : null}
						{option.label}
					</button>
				);
			})}
		</fieldset>
	);
	const countBadge =
		detailCount > 0 ? (
			<span
				className={cn(
					"flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[oklch(0.55_0.21_285)] px-[5px] text-[11px] font-bold text-white",
					isMobile && "absolute -top-[5px] -right-[5px]",
				)}
			>
				{detailCount}
			</span>
		) : null;
	const toggleClass = expanded
		? "border-[oklch(0.7_0.18_285/.4)] bg-[oklch(0.55_0.2_285/.16)]"
		: "border-white/10 bg-white/4 hover:border-white/24";

	return (
		<section
			aria-label="Filtros"
			className="relative z-[3] flex flex-col rounded-[20px] border border-white/8 backdrop-blur-[40px] backdrop-saturate-150 sm:rounded-[22px]"
			style={{
				animation: "zIn .6s .08s cubic-bezier(.22,.8,.3,1) both",
				background: "linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.02))",
				boxShadow: "inset 0 1px 0 rgba(255,255,255,.08),0 24px 50px -32px rgba(0,0,0,.95)",
			}}
		>
			{isMobile ? (
				<>
					<div className="flex gap-2 p-2.5">
						{searchField}
						<button
							aria-controls="transaction-filter-details"
							aria-expanded={expanded}
							aria-label={`${expanded ? "Minimizar" : "Expandir"} filtros`}
							className={cn(
								"relative flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border text-[#f4f4f8] transition-colors",
								toggleClass,
							)}
							onClick={() => setExpanded(value => !value)}
							type="button"
						>
							<LuSlidersHorizontal aria-hidden="true" className="size-[17px]" />
							{countBadge}
						</button>
					</div>
					<ScrollArea className="min-w-0" horizontalScrollbar verticalScrollbar={false}>
						<div className="w-max min-w-full px-2.5 pb-3">{typeGroup}</div>
					</ScrollArea>
				</>
			) : (
				<div className="flex flex-wrap items-center gap-2.5 p-3">
					{searchField}
					{typeGroup}
					<button
						aria-controls="transaction-filter-details"
						aria-expanded={expanded}
						aria-label={`${expanded ? "Minimizar" : "Expandir"} filtros`}
						className={cn(
							"flex h-[42px] cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-[13px] font-semibold text-[#f4f4f8] transition-colors",
							toggleClass,
						)}
						onClick={() => setExpanded(value => !value)}
						type="button"
					>
						<LuSlidersHorizontal aria-hidden="true" className="size-[15px]" />
						Filtros
						{countBadge}
						{expanded ? (
							<LuChevronUp aria-hidden="true" className="size-[15px]" />
						) : (
							<LuChevronDown aria-hidden="true" className="size-[15px]" />
						)}
					</button>
				</div>
			)}
			{expanded ? (
				<div
					className="grid grid-cols-2 gap-2.5 border-t border-white/6 px-2.5 py-3 sm:grid-cols-3 sm:px-3 sm:py-3.5 lg:grid-cols-[1.3fr_repeat(4,minmax(0,1fr))]"
					id="transaction-filter-details"
					style={{ animation: "zFade .2s ease" }}
				>
					<FilterField className="col-span-2 sm:col-span-1" label="Data">
						<DateRangePicker
							className={cn(
								"h-11 w-full max-w-full min-w-0 gap-2.5 overflow-hidden rounded-xl px-3 text-[13px] sm:h-10 [&>span]:flex-1 [&>span]:truncate [&>span]:text-left",
								hasDate
									? "border-[oklch(0.7_0.18_285/.4)] bg-[oklch(0.55_0.2_285/.12)] [&>svg:first-child]:text-[oklch(0.82_0.12_285)]"
									: "border-white/8 bg-white/[.035]",
							)}
							onChange={value => set("dateRange", value)}
							value={filters.dateRange}
						/>
					</FilterField>
					<CustomSelect
						className="min-w-0 [&_button[role=combobox]]:max-sm:h-11"
						icon={isMobile ? undefined : <LuWalletCards />}
						label="Origem"
						onValueChange={value => set("source", value as TransactionFiltersValue["source"])}
						options={sourceOptions}
						placeholder="Todas as origens"
						sortOptions={false}
						value={filters.source}
						variant="glass"
					/>
					<CustomSelect
						className="min-w-0 [&_button[role=combobox]]:max-sm:h-11"
						icon={isMobile ? undefined : <LuEye />}
						label="Visibilidade"
						onValueChange={value =>
							set("visibility", value as TransactionFiltersValue["visibility"])
						}
						options={visibilityOptions}
						placeholder="Todas as transações"
						sortOptions={false}
						value={filters.visibility}
						variant="glass"
					/>
					<CustomSelect
						className="min-w-0 [&_button[role=combobox]]:max-sm:h-11"
						error={accountsQuery.error?.message}
						icon={isMobile ? undefined : <LuLandmark />}
						isLoading={accountsRequested && accountsQuery.isPending}
						label="Conta"
						onOpenChange={open => {
							if (open) setAccountsRequested(true);
						}}
						onRetry={() => void accountsQuery.refetch()}
						onValueChange={value => set("accountId", value)}
						options={[
							{ label: "Todas as contas", special: true, value: "all" },
							...(accountsQuery.data ?? [])
								.toSorted(compareFinancialAccountsByOptionLabel)
								.map(account => ({
									label: accountLabel(account),
									value: account.id,
								})),
						]}
						placeholder="Todas as contas"
						searchable
						sortOptions={false}
						value={filters.accountId}
						variant="glass"
					/>
					<CustomSelect
						className="min-w-0 [&_button[role=combobox]]:max-sm:h-11"
						icon={isMobile ? undefined : <LuTag />}
						label="Tag"
						onValueChange={value => set("tag", value)}
						options={[
							{ label: "Todas as tags", special: true, value: "all" },
							...[...tags].map(value => ({ label: value, value })),
						]}
						placeholder="Todas as tags"
						searchable
						value={filters.tag}
						variant="glass"
					/>
				</div>
			) : null}
			{hasFilters ? (
				<div className="flex flex-wrap items-center gap-2 border-t border-white/6 px-2.5 py-2 sm:px-3 sm:py-2.5">
					{isMobile ? null : <span className="text-xs text-[#8b8b9e]">Filtros ativos</span>}
					{activeChips.map(chip => (
						<ActiveFilterChip
							key={chip.label}
							label={chip.label}
							onRemove={chip.reset}
							value={chip.value}
						/>
					))}
					<button
						className="ml-auto flex h-7 cursor-pointer items-center gap-1.5 rounded-[9px] px-2 text-xs font-semibold whitespace-nowrap text-[#a3a3b4] transition-colors hover:bg-white/6 hover:text-[#f4f4f8] sm:px-2.5"
						onClick={onClear}
						type="button"
					>
						<LuX aria-hidden="true" className="size-[13px]" />
						Limpar filtros
					</button>
				</div>
			) : null}
		</section>
	);
});
