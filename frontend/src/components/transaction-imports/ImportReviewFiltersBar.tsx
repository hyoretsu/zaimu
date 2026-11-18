import { LuSearch, LuX } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { FormSection } from "@/components/ui/FormSection";
import { Input } from "@/components/ui/Input";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import {
	countActiveImportReviewFilters,
	type ImportReviewFilters,
	initialImportReviewFilters,
} from "./import-review-filters";

export function ImportReviewFiltersBar({
	accountOptions,
	filters,
	onChange,
}: {
	accountOptions: { label: string; value: string }[];
	filters: ImportReviewFilters;
	onChange: (filters: ImportReviewFilters) => void;
}) {
	const [search, setSearch] = useDebouncedInput(filters.search, value =>
		onChange({ ...filters, search: value }),
	);
	const set = <Key extends keyof ImportReviewFilters>(key: Key, value: ImportReviewFilters[Key]) =>
		onChange({ ...filters, [key]: value });
	const activeCount = countActiveImportReviewFilters(filters);

	return (
		<div className="mb-4 space-y-3">
			<div className="relative">
				<LuSearch
					aria-hidden="true"
					className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
				/>
				<Input
					aria-label="Pesquisar transações do extrato"
					className="h-10 pl-9"
					onChange={event => setSearch(event.currentTarget.value)}
					placeholder="Pesquisar"
					type="text"
					value={search}
				/>
			</div>
			<FormSection
				summary={
					activeCount > 0 ? `${activeCount} ${activeCount === 1 ? "ativo" : "ativos"}` : undefined
				}
				title="Filtros"
			>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<CustomSelect
						className="min-w-0"
						label="Tipo"
						onValueChange={value => set("type", value as ImportReviewFilters["type"])}
						options={[
							{ label: "Todos", value: "all" },
							{ label: "Entradas", value: "INCOME" },
							{ label: "Saídas", value: "EXPENSE" },
							{ label: "Transferências", value: "TRANSFER" },
							{ label: "Rendimentos", value: "YIELD" },
						]}
						placeholder="Todos os tipos"
						sortOptions={false}
						value={filters.type}
					/>
					<CustomSelect
						className="min-w-0"
						label="Situação"
						onValueChange={value => set("status", value as ImportReviewFilters["status"])}
						options={[
							{ label: "Todas", value: "all" },
							{ label: "Com pendências", value: "pending" },
							{ label: "Sem pendências", value: "clean" },
						]}
						placeholder="Todas as situações"
						sortOptions={false}
						value={filters.status}
					/>
					<CustomSelect
						className="min-w-0"
						label="Conta"
						onValueChange={value => set("accountId", value)}
						options={[
							{ label: "Todas as contas", special: true, value: "all" },
							...accountOptions,
						]}
						placeholder="Todas as contas"
						value={filters.accountId}
					/>
				</div>
				{activeCount > 0 && (
					<Button
						className="cursor-pointer"
						onClick={() => onChange(initialImportReviewFilters)}
						size="sm"
						variant="outline"
					>
						<LuX /> Limpar filtros ({activeCount})
					</Button>
				)}
			</FormSection>
		</div>
	);
}
