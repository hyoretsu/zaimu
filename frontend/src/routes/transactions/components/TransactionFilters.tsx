import { useQuery } from "@tanstack/react-query";
import { memo, useState } from "react";
import { LuChevronDown, LuSearch, LuSlidersHorizontal, LuX } from "react-icons/lu";
import { useAccountOptionLabel } from "@/components/sharing";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { Transaction } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import { compareFinancialAccountsByOptionLabel } from "@/lib/financial-account";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { cn } from "@/lib/utils";
import {
	countActiveTransactionFilters,
	type TransactionFilters as TransactionFiltersValue,
} from "../-transaction-filters";

const typeOptions: { color?: string; label: string; value: TransactionFiltersValue["type"] }[] = [
	{ label: "Todos", value: "all" },
	{ color: "#34d399", label: "Entradas", value: "INCOME" },
	{ color: "#fb7185", label: "Saídas", value: "EXPENSE" },
	{ color: "#38bdf8", label: "Reembolsos", value: "REFUND" },
	{ color: "oklch(0.76 0.17 285)", label: "Transferências", value: "TRANSFER" },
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

	return (
		<section
			aria-label="Filtros"
			className="relative flex flex-col gap-4 rounded-[24px] border border-white/7 p-4 backdrop-blur-2xl backdrop-saturate-150 sm:p-5"
			style={{
				animation: "zIn .6s .08s cubic-bezier(.22,.8,.3,1) both",
				background: "linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))",
				boxShadow: "inset 0 1px 0 rgba(255,255,255,.08),0 24px 50px -32px rgba(0,0,0,.95)",
			}}
		>
			<div className="flex flex-wrap items-center gap-3">
				<div className="relative min-w-0 flex-[1_1_160px]">
					<Label className="sr-only" htmlFor="transaction-search">
						Pesquisar transações
					</Label>
					<LuSearch
						aria-hidden="true"
						className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#8b8b9e]"
					/>
					<Input
						className="h-11 rounded-[14px] border-white/10 bg-white/4 pr-10 pl-10 text-[15px] placeholder:text-[#75758a] focus-visible:border-[oklch(0.7_0.18_285/.6)]"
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
				<div className="flex items-center gap-2">
					<button
						aria-controls="transaction-filter-details"
						aria-expanded={expanded}
						aria-label={`${expanded ? "Minimizar" : "Expandir"} filtros`}
						className={cn(
							"flex h-11 cursor-pointer items-center gap-2 rounded-[14px] border px-4 text-sm font-semibold transition-colors",
							expanded
								? "border-[oklch(0.7_0.18_285/.4)] bg-[oklch(0.55_0.2_285/.16)] text-[#f4f4f8]"
								: "border-white/10 bg-white/4 text-[#e4e4ee] hover:border-white/28",
						)}
						onClick={() => setExpanded(value => !value)}
						type="button"
					>
						<LuSlidersHorizontal aria-hidden="true" className="size-4" />
						Filtros
						{detailCount > 0 ? (
							<span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[oklch(0.55_0.21_285)] px-1.5 text-[11px] font-bold text-white">
								{detailCount}
							</span>
						) : null}
						<LuChevronDown
							aria-hidden="true"
							className={cn(
								"size-4 transition-transform duration-200",
								expanded && "rotate-180",
							)}
						/>
					</button>
					{hasFilters ? (
						<button
							className="flex h-11 cursor-pointer items-center gap-1.5 rounded-[14px] border border-white/10 bg-white/4 px-3.5 text-sm font-semibold text-[#e4e4ee] transition-colors hover:border-white/28"
							onClick={onClear}
							type="button"
						>
							<LuX aria-hidden="true" className="size-4" />
							Limpar filtros
						</button>
					) : null}
				</div>
			</div>
			<fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
				<legend className="sr-only">Tipo</legend>
				{typeOptions.map(option => {
					const active = filters.type === option.value;
					return (
						<button
							aria-pressed={active}
							className={cn(
								"flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-[13px] font-semibold transition-colors",
								active
									? "border-white/22 bg-white/12 text-[#f4f4f8] shadow-[inset_0_1px_0_rgba(255,255,255,.12)]"
									: "border-white/7 bg-white/3 text-[#a3a3b4] hover:border-white/18 hover:text-[#f4f4f8]",
							)}
							key={option.value}
							onClick={() => set("type", option.value)}
							type="button"
						>
							{option.color ? (
								<span
									aria-hidden="true"
									className="size-2 rounded-full"
									style={{ background: option.color }}
								/>
							) : null}
							{option.label}
						</button>
					);
				})}
			</fieldset>
			{expanded ? (
				<div
					className="grid grid-cols-2 gap-3 border-t border-white/6 pt-4 sm:grid-cols-3 lg:grid-cols-5"
					id="transaction-filter-details"
					style={{ animation: "zFade .2s ease" }}
				>
					<div className="col-span-2 grid min-w-0 gap-2 sm:col-span-1">
						<p className="text-[13px] leading-none font-medium text-[#c4c4d2]">Data</p>
						<DateRangePicker
							className="w-full max-w-full min-w-0 overflow-hidden [&>span]:truncate"
							onChange={value => set("dateRange", value)}
							value={filters.dateRange}
						/>
					</div>
					<CustomSelect
						className="min-w-0"
						label="Origem"
						onValueChange={value => set("source", value as TransactionFiltersValue["source"])}
						options={[
							{ label: "Todas", value: "all" },
							{ label: "Conta", value: "FINANCIAL_ACCOUNT" },
							{ label: "Cartão de crédito", value: "CREDIT_CARD" },
						]}
						placeholder="Todas as origens"
						sortOptions={false}
						value={filters.source}
						variant="glass"
					/>
					<CustomSelect
						className="min-w-0"
						label="Visibilidade"
						onValueChange={value =>
							set("visibility", value as TransactionFiltersValue["visibility"])
						}
						options={[
							{ label: "Todas", value: "all" },
							{ label: "Visíveis", value: "visible" },
							{ label: "Ocultas", value: "hidden" },
						]}
						placeholder="Todas as transações"
						sortOptions={false}
						value={filters.visibility}
						variant="glass"
					/>
					<CustomSelect
						className="min-w-0"
						error={accountsQuery.error?.message}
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
						className="min-w-0"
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
		</section>
	);
});
