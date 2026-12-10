import type { RecurrenceUnit } from "@zaimu/finance/recurrence";
import { LuCalendarRange } from "react-icons/lu";
import { DateTile } from "@/components/transactions/NewTransactionDialog/DateTile";
import { OptionPicker } from "@/components/transactions/NewTransactionDialog/OptionPicker";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateField } from "@/components/ui/DateField";
import { MonthYearPicker } from "@/components/ui/DateRangePicker/MonthYearPicker";

const yearOptions = () => Array.from({ length: 111 }, (_, i) => String(new Date().getFullYear() - 100 + i));

export function RecurrencePeriodField({
	appearance = "default",
	id,
	unit,
	value,
	onChange,
	disabled,
}: {
	/** `flow` matches the dark step dialogs (new purchase and new transaction). */
	appearance?: "default" | "flow";
	id: string;
	unit?: RecurrenceUnit;
	value: string;
	onChange: (value: string) => void;
	disabled: boolean;
}) {
	const flow = appearance === "flow";
	if (unit === "MONTH")
		return (
			<fieldset className="space-y-2" disabled={disabled}>
				<MonthYearPicker
					disabled={disabled}
					month={new Date(`${value}T12:00:00`)}
					onMonthChange={date => {
						if (!disabled)
							onChange(
								`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`,
							);
					}}
					required
				/>
			</fieldset>
		);
	if (unit === "YEAR")
		return flow ? (
			<OptionPicker
				id={id}
				label="Ano"
				locked={disabled ? "Aguarde" : undefined}
				onValueChange={year => {
					if (year) onChange(`${year}-01-01`);
				}}
				// Newest first: the years people pick are near the top and appear without a long stagger.
				options={yearOptions()
					.toReversed()
					.map(year => ({
						avatar: { color: "#a78bfa", icon: LuCalendarRange },
						label: year,
						value: year,
					}))}
				placeholder="Selecione o ano"
				required
				searchable
				value={value.slice(0, 4)}
			/>
		) : (
			<div className="space-y-2">
				<CustomSelect
					disabled={disabled}
					label="Ano"
					onValueChange={year => {
						if (year) onChange(`${year}-01-01`);
					}}
					options={yearOptions().map(year => ({ label: year, value: year }))}
					placeholder="Selecione o ano"
					required
					value={value.slice(0, 4)}
				/>
			</div>
		);
	if (flow)
		return (
			<fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0" disabled={disabled}>
				<DateTile
					id={id}
					label={unit === "WEEK" ? "Semana" : "Dia"}
					onValueChange={onChange}
					value={value}
				/>
				{unit === "WEEK" ? (
					<span className="px-1 text-xs text-[#8b8b9e]">
						Escolha qualquer dia da semana, de segunda a domingo.
					</span>
				) : null}
			</fieldset>
		);
	return (
		<DateField
			description={
				unit === "WEEK" ? "Escolha qualquer dia da semana, de segunda a domingo." : undefined
			}
			disabled={disabled}
			id={id}
			label={unit === "WEEK" ? "Semana" : "Dia"}
			name="occurrencePeriod"
			onValueChange={onChange}
			required
			value={value}
		/>
	);
}
