import { LuArrowDown, LuArrowLeftRight, LuArrowUp, LuSearch } from "react-icons/lu";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { cn } from "@/lib/utils";
import type { RecurringDirection } from "./types";

export type DirectionFilter = "all" | RecurringDirection;

const filterOptions = [
	{ icon: null, id: "all", label: "Todas" },
	{ icon: LuArrowDown, id: "INCOME", label: "Entradas" },
	{ icon: LuArrowUp, id: "EXPENSE", label: "Saídas" },
	{ icon: LuArrowLeftRight, id: "TRANSFER", label: "Transferências" },
] as const;

/** Direction segmented filter with per-direction counts and the debounced search field. */
export function RecurringToolbar({
	counts,
	filter,
	onFilterChange,
	onSearchChange,
	search,
}: {
	counts: Record<DirectionFilter, number>;
	filter: DirectionFilter;
	onFilterChange: (filter: DirectionFilter) => void;
	onSearchChange: (search: string) => void;
	search: string;
}) {
	const [searchInput, setSearchInput] = useDebouncedInput(search, onSearchChange);
	return (
		<div className="flex flex-wrap items-center gap-2.5">
			<fieldset
				aria-label="Tipo"
				className="m-0 flex max-w-full [scrollbar-width:none] gap-0.5 overflow-x-auto rounded-[15px] border border-white/8 bg-black/22 p-1 max-lg:w-full"
			>
				{filterOptions.map(option => {
					const active = filter === option.id;
					return (
						<button
							aria-pressed={active}
							className={cn(
								"flex h-9 flex-[0_0_auto] cursor-pointer items-center justify-center gap-[7px] rounded-[11px] border px-[13px] text-[13px] font-semibold whitespace-nowrap transition-colors max-lg:flex-[1_0_auto] [&_svg]:size-3.5",
								active
									? "border-white/16 bg-[oklch(0.55_0.21_285)] text-white"
									: "border-transparent bg-transparent text-[#a3a3b4] hover:text-[#e4e4ee]",
							)}
							key={option.id}
							onClick={() => onFilterChange(option.id)}
							type="button"
						>
							{option.icon ? <option.icon aria-hidden="true" /> : null}
							{option.label}
							<span
								className={cn(
									"text-[11.5px] tabular-nums",
									active ? "text-white/75" : "text-[#75758a]",
								)}
							>
								{counts[option.id]}
							</span>
						</button>
					);
				})}
			</fieldset>
			<div className="relative min-w-0 flex-[1_1_220px]">
				<LuSearch
					aria-hidden="true"
					className="pointer-events-none absolute top-[14px] left-3.5 size-4 text-[#8b8b9e]"
				/>
				<input
					aria-label="Pesquisar recorrências"
					className="h-11 w-full rounded-[14px] border border-white/8 bg-black/20 pr-3 pl-10 text-sm text-[#f8f8fb] outline-none placeholder:text-[#75758a] focus-visible:border-[oklch(0.7_0.18_285/.6)]"
					onChange={event => setSearchInput(event.target.value)}
					placeholder="Nome, conta, loja ou tag"
					type="search"
					value={searchInput}
				/>
			</div>
		</div>
	);
}
