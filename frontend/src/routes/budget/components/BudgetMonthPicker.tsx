import { addMonths, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useState } from "react";
import { LuCalendarDays, LuChevronDown, LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { cn } from "@/lib/utils";
import { budgetMonthLabel } from "./budget-period";
import { budgetIconButton, budgetMenuPanel, budgetSecondaryButton } from "./budget-styles";

const months = Array.from({ length: 12 }, (_, index) => {
	const date = new Date(2026, index, 1);
	return {
		label: format(date, "MMM", { locale: ptBR }).replace(".", ""),
		name: format(date, "MMMM", { locale: ptBR }),
		value: String(index + 1).padStart(2, "0"),
	};
});

/** Steps month by month, or opens a year of months to jump straight to one. */
export function BudgetMonthPicker({ month, onChange }: { month: string; onChange: (month: string) => void }) {
	const [open, setOpen] = useState(false);
	const [year, setYear] = useState(Number(month.slice(0, 4)));
	const step = (amount: number) =>
		onChange(format(addMonths(new Date(`${month}-01T12:00:00`), amount), "yyyy-MM"));
	return (
		<div className="flex min-w-0 items-center gap-1">
			<button
				aria-label="Mês anterior"
				className={cn(budgetIconButton, "size-9")}
				onClick={() => step(-1)}
				type="button"
			>
				<LuChevronLeft aria-hidden="true" />
			</button>
			<Popover
				onOpenChange={next => {
					if (next) setYear(Number(month.slice(0, 4)));
					setOpen(next);
				}}
				open={open}
			>
				<PopoverTrigger asChild>
					<button
						aria-label={`Selecionar mês do orçamento, ${budgetMonthLabel(month)}`}
						className={cn(budgetSecondaryButton, "h-9 min-w-0 px-3 text-[13.5px]")}
						type="button"
					>
						<LuCalendarDays aria-hidden="true" />
						<span className="truncate first-letter:uppercase">{budgetMonthLabel(month)}</span>
						<LuChevronDown aria-hidden="true" className="text-[#8b8b9e]" />
					</button>
				</PopoverTrigger>
				<PopoverContent
					align="end"
					className={cn(budgetMenuPanel, "w-[280px] gap-2.5 rounded-[18px] p-3")}
					sideOffset={6}
				>
					<div className="flex items-center justify-between">
						<button
							aria-label="Ano anterior"
							className={cn(budgetIconButton, "size-8")}
							onClick={() => setYear(current => current - 1)}
							type="button"
						>
							<LuChevronLeft aria-hidden="true" />
						</button>
						<span aria-live="polite" className="text-sm font-bold text-[#f4f4f8] tabular-nums">
							{year}
						</span>
						<button
							aria-label="Próximo ano"
							className={cn(budgetIconButton, "size-8")}
							onClick={() => setYear(current => current + 1)}
							type="button"
						>
							<LuChevronRight aria-hidden="true" />
						</button>
					</div>
					<div className="grid grid-cols-3 gap-1.5">
						{months.map(option => {
							const value = `${year}-${option.value}`;
							const selected = value === month;
							return (
								<button
									aria-label={`${option.name} de ${year}`}
									aria-pressed={selected}
									className={cn(
										"h-9 cursor-pointer rounded-[10px] border text-[13px] font-semibold capitalize transition-colors",
										selected
											? "border-white/18 bg-[oklch(0.55_0.21_285)] text-white"
											: "border-white/6 bg-white/3 text-[#c4c4d2] hover:bg-white/10 hover:text-[#f4f4f8]",
									)}
									key={option.value}
									onClick={() => {
										onChange(value);
										setOpen(false);
									}}
									type="button"
								>
									{option.label}
								</button>
							);
						})}
					</div>
				</PopoverContent>
			</Popover>
			<button
				aria-label="Próximo mês"
				className={cn(budgetIconButton, "size-9")}
				onClick={() => step(1)}
				type="button"
			>
				<LuChevronRight aria-hidden="true" />
			</button>
		</div>
	);
}
