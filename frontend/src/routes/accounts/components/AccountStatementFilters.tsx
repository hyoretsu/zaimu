import { LuSearch, LuX } from "react-icons/lu";
import { z } from "zod";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import type { Transaction } from "@/lib/api";
import { type ViewParameter, viewString } from "@/lib/view-state";

export interface AccountStatementFiltersValue {
	search: string;
	tag: string;
	type: "all" | Transaction["type"];
}

export const initialAccountStatementFilters: AccountStatementFiltersValue = {
	search: "",
	tag: "all",
	type: "all",
};

export const accountStatementFiltersSchema = z.object({
	search: viewString,
	tag: viewString,
	type: z.enum(["all", "INCOME", "EXPENSE", "REFUND", "TRANSFER"]),
});

export const accountStatementFilterParameters: ViewParameter[] = [
	{ parameter: "statementSearch", path: "search" },
	{ parameter: "statementTag", path: "tag" },
	{ parameter: "statementType", path: "type" },
];

export function hasAccountStatementFilters(filters: AccountStatementFiltersValue) {
	return filters.search !== "" || filters.tag !== "all" || filters.type !== "all";
}

export function AccountStatementFilters({
	filters,
	onChange,
	transactions,
}: {
	filters: AccountStatementFiltersValue;
	onChange: (filters: AccountStatementFiltersValue) => void;
	transactions: Transaction[];
}) {
	const [search, setSearch] = useDebouncedInput(filters.search, value =>
		onChange({ ...filters, search: value }),
	);
	const tags = new Set<string>();
	for (const transaction of transactions) for (const tag of transaction.tags ?? []) tags.add(tag);
	if (filters.tag !== "all") tags.add(filters.tag);
	return (
		<div className="grid shrink-0 grid-cols-2 gap-3">
			<div className="col-span-2 grid min-w-0 gap-2">
				<Label htmlFor="account-statement-search">Pesquisar no extrato</Label>
				<div className="relative">
					<LuSearch
						aria-hidden="true"
						className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
					/>
					<Input
						className="h-10 pl-9"
						data-no-autofocus
						id="account-statement-search"
						name="account-statement-search"
						onChange={event => setSearch(event.currentTarget.value)}
						placeholder="Descrição, valor, data..."
						type="text"
						value={search}
					/>
				</div>
			</div>
			<CustomSelect
				className="min-w-0"
				label="Tipo"
				onValueChange={value =>
					onChange({ ...filters, type: value as AccountStatementFiltersValue["type"] })
				}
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
				label="Tag"
				onValueChange={value => onChange({ ...filters, tag: value })}
				options={[
					{ label: "Todas as tags", special: true, value: "all" },
					...[...tags].map(value => ({ label: value, value })),
				]}
				placeholder="Todas as tags"
				searchable
				value={filters.tag}
			/>
			{hasAccountStatementFilters(filters) ? (
				<div className="col-span-2">
					<Button
						onClick={() => onChange(initialAccountStatementFilters)}
						size="sm"
						type="button"
						variant="outline"
					>
						<LuX /> Limpar filtros
					</Button>
				</div>
			) : null}
		</div>
	);
}
