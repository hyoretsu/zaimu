import { useQuery } from "@tanstack/react-query";
import { memo, useState } from "react";
import { LuSearch, LuX } from "react-icons/lu";
import { useAccountOptionLabel } from "@/components/sharing";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { FormSection } from "@/components/ui/FormSection";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { Transaction } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import { compareFinancialAccountsByOptionLabel } from "@/lib/financial-account";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import {
	countActiveTransactionFilters,
	type TransactionFilters as TransactionFiltersValue,
} from "../-transaction-filters";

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

	return (
		<FormSection
			defaultExpanded={!isMobile}
			summary={
				hasFilters
					? `${activeFilterCount} ${activeFilterCount === 1 ? "ativo" : "ativos"}`
					: undefined
			}
			title="Filtros"
		>
			<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
				<div className="col-span-2 grid min-w-0 gap-2 sm:col-span-3 lg:col-span-2 xl:col-span-2">
					<Label htmlFor="transaction-search">Pesquisar transações</Label>
					<div className="relative">
						<LuSearch
							aria-hidden="true"
							className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
						/>
						<Input
							className="h-10 pl-9"
							id="transaction-search"
							name="transaction-search"
							onChange={event => setSearch(event.currentTarget.value)}
							placeholder="Descrição, valor, horário, data, dívida, conta..."
							type="text"
							value={search}
						/>
					</div>
				</div>
				<div className="grid min-w-0 gap-2">
					<p className="text-sm leading-none font-medium">Data</p>
					<DateRangePicker
						className="w-full max-w-full min-w-0 overflow-hidden [&>span]:truncate"
						onChange={value => set("dateRange", value)}
						value={filters.dateRange}
					/>
				</div>
				<CustomSelect
					className="min-w-0"
					label="Tipo"
					onValueChange={value => set("type", value as TransactionFiltersValue["type"])}
					options={[
						{ label: "Todos", value: "all" },
						{ label: "Entradas", value: "INCOME" },
						{ label: "Saídas", value: "EXPENSE" },
						{ label: "Reembolsos", value: "REFUND" },
						{ label: "Transferências", value: "TRANSFER" },
					]}
					placeholder="Todos os tipos"
					sortOptions={false}
					value={filters.type}
				/>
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
				/>
				<CustomSelect
					className="min-w-0"
					label="Visibilidade"
					onValueChange={value => set("visibility", value as TransactionFiltersValue["visibility"])}
					options={[
						{ label: "Todas", value: "all" },
						{ label: "Visíveis", value: "visible" },
						{ label: "Ocultas", value: "hidden" },
					]}
					placeholder="Todas as transações"
					sortOptions={false}
					value={filters.visibility}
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
				/>
				{hasFilters ? (
					<ActionGroup className="col-span-full self-end xl:col-span-4">
						<Button onClick={onClear} size="sm" type="button" variant="outline">
							<LuX /> Limpar filtros
						</Button>
					</ActionGroup>
				) : null}
			</div>
		</FormSection>
	);
});
