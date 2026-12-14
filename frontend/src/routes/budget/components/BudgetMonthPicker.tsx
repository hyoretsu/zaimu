import { addMonths, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useState } from "react";
import { LuCalendarDays, LuChevronDown, LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { MenuPanel } from "@/components/ui/MenuPanel";
import { Popover, PopoverTrigger } from "@/components/ui/Popover";
import { cn } from "@/lib/utils";
import { budgetMonthLabel } from "./budget-period";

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
			<Button aria-label="Mês anterior" onClick={() => step(-1)} size="icon" variant="outline">
				<LuChevronLeft aria-hidden="true" />
			</Button>
			<Popover
				onOpenChange={next => {
					if (next) setYear(Number(month.slice(0, 4)));
					setOpen(next);
				}}
				open={open}
			>
				<PopoverTrigger asChild>
					<Button
						aria-label={`Selecionar mês do orçamento, ${budgetMonthLabel(month)}`}
						className="min-w-0 text-[13.5px]"
						variant="outline"
					>
						<LuCalendarDays aria-hidden="true" />
						<span className="truncate first-letter:uppercase">{budgetMonthLabel(month)}</span>
						<LuChevronDown aria-hidden="true" className="text-[#8b8b9e]" />
					</Button>
				</PopoverTrigger>
				<MenuPanel align="end" className="w-[280px] gap-2.5 rounded-[18px] p-3" sideOffset={6}>
					<div className="flex items-center justify-between">
						<Button
							aria-label="Ano anterior"
							onClick={() => setYear(current => current - 1)}
							size="icon-sm"
							variant="outline"
						>
							<LuChevronLeft aria-hidden="true" />
						</Button>
						<span aria-live="polite" className="text-sm font-bold text-[#f4f4f8] tabular-nums">
							{year}
						</span>
						<Button
							aria-label="Próximo ano"
							onClick={() => setYear(current => current + 1)}
							size="icon-sm"
							variant="outline"
						>
							<LuChevronRight aria-hidden="true" />
						</Button>
					</div>
					<div className="grid grid-cols-3 gap-1.5">
						{months.map(option => {
							const value = `${year}-${option.value}`;
							const selected = value === month;
							return (
								<Button
									aria-label={`${option.name} de ${year}`}
									aria-pressed={selected}
									className={cn(
										"rounded-[10px] text-[13px] capitalize",
										!selected && "border-white/6 bg-white/3 text-[#c4c4d2]",
									)}
									key={option.value}
									onClick={() => {
										onChange(value);
										setOpen(false);
									}}
									variant={selected ? "default" : "outline"}
								>
									{option.label}
								</Button>
							);
						})}
					</div>
				</MenuPanel>
			</Popover>
			<Button aria-label="Próximo mês" onClick={() => step(1)} size="icon" variant="outline">
				<LuChevronRight aria-hidden="true" />
			</Button>
		</div>
	);
}
