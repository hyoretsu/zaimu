import { LuChevronDown, LuChevronUp, LuSearch, LuSlidersHorizontal, LuX } from "react-icons/lu";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { cn } from "@/lib/utils";
import {
	countActiveImportReviewFilters,
	type ImportReviewFilters,
	initialImportReviewFilters,
} from "./import-review-filters";
import { ReviewSegmented } from "./ReviewSegmented";

const typeOptions: { label: string; value: ImportReviewFilters["type"] }[] = [
	{ label: "Todos", value: "all" },
	{ label: "Entradas", value: "INCOME" },
	{ label: "Saídas", value: "EXPENSE" },
	{ label: "Transferências", value: "TRANSFER" },
	{ label: "Rendimentos", value: "YIELD" },
];

const statusOptions: { label: string; value: ImportReviewFilters["status"] }[] = [
	{ label: "Todas", value: "all" },
	{ label: "Com pendências", value: "pending" },
	{ label: "Sem pendências", value: "clean" },
];

/** Search field, the Filtros toggle with its active count, and the expandable type, status and account filters. */
export function ImportReviewFiltersBar({
	accountOptions,
	filters,
	mobile,
	onChange,
	onOpenChange,
	open,
}: {
	accountOptions: { label: string; value: string }[];
	filters: ImportReviewFilters;
	mobile: boolean;
	onChange: (filters: ImportReviewFilters) => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const [search, setSearch] = useDebouncedInput(filters.search, value =>
		onChange({ ...filters, search: value }),
	);
	const set = <Key extends keyof ImportReviewFilters>(key: Key, value: ImportReviewFilters[Key]) =>
		onChange({ ...filters, [key]: value });
	const activeCount = countActiveImportReviewFilters(filters);
	const highlighted = open || activeCount > 0;
	const Chevron = open ? LuChevronUp : LuChevronDown;

	return (
		<>
			<div className="flex gap-2">
				<div className="relative min-w-0 flex-1">
					<LuSearch
						aria-hidden="true"
						className="pointer-events-none absolute top-[13px] left-[13px] size-4 text-[#8b8b9e]"
					/>
					<input
						aria-label="Pesquisar transações do extrato"
						className="h-[42px] w-full rounded-[12px] border border-white/8 bg-black/20 py-0 pr-3 pl-[38px] text-sm text-[#f8f8fb] outline-none placeholder:text-[#75758a] focus-visible:border-[oklch(0.7_0.18_285/.5)]"
						name="search"
						onChange={event => setSearch(event.currentTarget.value)}
						placeholder="Pesquisar"
						type="text"
						value={search}
					/>
				</div>
				<button
					aria-expanded={open}
					className={cn(
						"relative flex h-[42px] shrink-0 cursor-pointer items-center gap-[7px] rounded-[12px] border px-[13px] text-[13.5px] font-semibold text-[#f4f4f8] transition-colors",
						highlighted
							? "border-[oklch(0.7_0.18_285/.4)] bg-[oklch(0.55_0.2_285/.14)]"
							: "border-white/10 bg-white/4 hover:bg-white/10",
					)}
					onClick={() => onOpenChange(!open)}
					type="button"
				>
					<LuSlidersHorizontal aria-hidden="true" className="size-[15px]" />
					Filtros
					{activeCount > 0 ? (
						<span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[oklch(0.55_0.21_285)] px-[5px] text-[11px] font-bold text-white">
							{activeCount}
						</span>
					) : null}
					<Chevron aria-hidden="true" className="size-3.5 text-[#8b8b9e]" />
				</button>
			</div>
			{open ? (
				<div className="flex [animation:zgRise_.25s_ease_both] flex-col gap-3 rounded-2xl border border-white/7 bg-white/[.025] p-3">
					<ReviewSegmented
						label="Tipo"
						onChange={value => set("type", value)}
						options={typeOptions}
						value={filters.type}
					/>
					<div className={cn("grid gap-3", mobile ? "grid-cols-1" : "grid-cols-2")}>
						<ReviewSegmented
							label="Situação"
							onChange={value => set("status", value)}
							options={statusOptions}
							value={filters.status}
						/>
						<ReviewSegmented
							label="Conta"
							onChange={value => set("accountId", value)}
							options={[{ label: "Todas as contas", value: "all" }, ...accountOptions]}
							value={filters.accountId}
						/>
					</div>
					{activeCount > 0 ? (
						<button
							className="flex h-8 cursor-pointer items-center gap-1.5 self-start rounded-[10px] border border-white/10 bg-white/4 px-[11px] text-[12.5px] font-semibold text-[#e4e4ee] transition-colors hover:bg-white/10"
							onClick={() => onChange(initialImportReviewFilters)}
							type="button"
						>
							<LuX aria-hidden="true" className="size-[13px]" />
							Limpar filtros ({activeCount})
						</button>
					) : null}
				</div>
			) : null}
		</>
	);
}
