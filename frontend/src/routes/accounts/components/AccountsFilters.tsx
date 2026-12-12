import type { IconType } from "react-icons";
import {
	LuBanknote,
	LuBitcoin,
	LuLandmark,
	LuLayoutGrid,
	LuPiggyBank,
	LuSearch,
	LuSparkles,
	LuWallet,
} from "react-icons/lu";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { cn } from "@/lib/utils";
import type { AccountFilters, FilterableAccountType } from "./account-filters";

const typeChips: Record<FilterableAccountType, { icon: IconType; label: string }> = {
	CASH: { icon: LuBanknote, label: "Dinheiro" },
	CHECKING: { icon: LuLandmark, label: "Corrente" },
	CRYPTO: { icon: LuBitcoin, label: "Cripto" },
	INVESTMENT: { icon: LuWallet, label: "Investimentos" },
	REWARDS: { icon: LuSparkles, label: "Recompensas" },
	SAVINGS: { icon: LuPiggyBank, label: "Poupança" },
};

/** Search by institution or account plus one chip per account type present, each with its count. */
export function AccountsFilters({
	filters,
	mobile,
	onChange,
	resultLabel,
	total,
	types,
}: {
	filters: AccountFilters;
	mobile: boolean;
	onChange: (filters: AccountFilters) => void;
	resultLabel: string;
	total: number;
	types: Array<{ count: number; type: FilterableAccountType }>;
}) {
	const [search, setSearch] = useDebouncedInput(filters.search, value =>
		onChange({ ...filters, search: value }),
	);
	const chips = [
		{ count: total, icon: LuLayoutGrid, label: "Todos", value: "all" as const },
		...types.map(({ count, type }) => ({ count, ...typeChips[type], value: type })),
	];
	return (
		<div className="flex min-w-0 flex-col gap-2.5">
			<div className="flex flex-wrap items-center gap-2.5">
				<div className="relative min-w-0 flex-[1_1_240px]">
					<LuSearch
						aria-hidden="true"
						className="pointer-events-none absolute top-[13px] left-3.5 size-4 text-[#8b8b9e]"
					/>
					<input
						aria-label="Pesquisar contas"
						autoComplete="off"
						className="h-[42px] w-full rounded-[13px] border border-white/8 bg-black/20 pr-3 pl-10 text-sm text-[#f8f8fb] outline-none placeholder:text-[#75758a] focus:border-[oklch(0.7_0.18_285/.5)]"
						name="account-search"
						onChange={event => setSearch(event.currentTarget.value)}
						placeholder="Instituição ou conta"
						type="text"
						value={search}
					/>
				</div>
				{mobile ? null : <p className="m-0 text-[13px] text-[#8b8b9e]">{resultLabel}</p>}
			</div>
			<ScrollArea className={cn(mobile && "-mx-4")} horizontalScrollbar verticalScrollbar={false}>
				<fieldset className={cn("m-0 flex w-max gap-1.5 border-0 p-0", mobile && "px-4")}>
					<legend className="sr-only">Tipo de conta</legend>
					{chips.map(chip => {
						const on = filters.type === chip.value;
						return (
							<button
								aria-pressed={on}
								className={cn(
									"flex h-[34px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold whitespace-nowrap transition-colors",
									on
										? "border-[oklch(0.7_0.18_285/.5)] bg-[oklch(0.55_0.2_285/.2)] text-white"
										: "border-white/8 bg-white/3 text-[#c4c4d2] hover:border-white/18",
								)}
								key={chip.value}
								onClick={() => onChange({ ...filters, search, type: chip.value })}
								type="button"
							>
								<chip.icon aria-hidden="true" className="size-3.5" />
								{chip.label}
								<span
									className={cn(
										"text-[11.5px] tabular-nums",
										on ? "text-[oklch(0.88_0.08_285)]" : "text-[#75758a]",
									)}
								>
									{chip.count}
								</span>
							</button>
						);
					})}
				</fieldset>
			</ScrollArea>
		</div>
	);
}
