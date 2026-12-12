import { recurrenceDates, type RecurrenceUnit } from "@zaimu/finance/recurrence";
import { LuRepeat2 } from "react-icons/lu";
import { DateField } from "@/components/ui/DateField";
import { FormFieldRow } from "@/components/ui/FormFieldRow";
import { formatLocalDate, getLocalDateKey } from "@/lib/date";
import { weekdayOptions } from "./constants";
import { getRecurrenceScheduleSummary } from "./recurrence-schedule";
import { RecurrenceNumberField } from "./RecurrenceNumberField";
import { RecurrenceSegmented } from "./RecurrenceSegmented";
import { scheduleLabel, type UnifiedRecurringDraft, unitLabels } from "./unified-types";

/** Cadence line and the next three dates of the schedule being edited; empty while it is incomplete. */
export function recurrenceDraftPreview(draft: UnifiedRecurringDraft, today = getLocalDateKey()) {
	const interval = Number(draft.interval);
	const dayOfMonth = Number(draft.dayOfMonth);
	const monthly = draft.unit === "MONTH" || draft.unit === "YEAR";
	const dayOfWeek = draft.unit === "WEEK" && draft.dayOfWeek !== "default" ? Number(draft.dayOfWeek) : null;
	if (!draft.startDate || !Number.isInteger(interval) || interval < 1) return undefined;
	if (monthly && (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31)) return undefined;
	const summary = getRecurrenceScheduleSummary(
		draft.unit,
		draft.startDate,
		monthly ? dayOfMonth : null,
		dayOfWeek,
	);
	let dates: string[] = [];
	try {
		dates = recurrenceDates(
			{
				dayOfMonth: monthly ? dayOfMonth : null,
				dayOfWeek,
				endDate: draft.endDate || null,
				interval,
				startDate: draft.startDate,
				unit: draft.unit,
			},
			Math.max(draft.startDate, today),
			"9999-12-31",
			3,
		);
	} catch {
		return undefined;
	}
	return {
		cadence: [scheduleLabel(draft.unit, interval), summary].filter(Boolean).join(" · "),
		dates: dates.map(date => formatLocalDate(date)),
	};
}
export function RecurrenceScheduleFields({
	draft,
	set,
	disabled = false,
}: {
	draft: UnifiedRecurringDraft;
	disabled?: boolean;
	set: <K extends keyof UnifiedRecurringDraft>(key: K, value: UnifiedRecurringDraft[K]) => void;
}) {
	const preview = recurrenceDraftPreview(draft);
	return (
		<div className="grid gap-4">
			<div className="grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
				<RecurrenceNumberField
					label="Repetir a cada"
					name="recurrence-interval"
					onChange={value => set("interval", value)}
					placeholder="3"
					value={draft.interval}
				/>
				<RecurrenceSegmented
					disabled={disabled}
					label="Unidade"
					onValueChange={value => set("unit", value)}
					options={(Object.entries(unitLabels) as [RecurrenceUnit, string][]).map(
						([value, label]) => ({
							label,
							value,
						}),
					)}
					required
					value={draft.unit}
				/>
			</div>
			<FormFieldRow>
				<DateField
					disabled={disabled}
					id="recurrence-start"
					label="Data inicial"
					name="recurrence-start"
					onValueChange={value => set("startDate", value)}
					placeholder="dd/mm/aaaa"
					required
					value={draft.startDate}
				/>
				<DateField
					disabled={disabled}
					id="recurrence-end"
					label="Data final"
					min={draft.startDate}
					name="recurrence-end"
					onValueChange={value => set("endDate", value)}
					placeholder="Sem data final"
					value={draft.endDate}
				/>
			</FormFieldRow>
			{(draft.unit === "MONTH" || draft.unit === "YEAR") && (
				<RecurrenceNumberField
					label="Dia do mês"
					name="recurrence-day"
					onChange={value => set("dayOfMonth", value)}
					placeholder="31"
					value={draft.dayOfMonth}
				/>
			)}
			{draft.unit === "WEEK" && (
				<RecurrenceSegmented
					disabled={disabled}
					label="Dia da semana"
					layout="chips"
					onValueChange={value => set("dayOfWeek", value)}
					options={weekdayOptions.map(option => ({
						label: option.label,
						value: option.value as string,
					}))}
					value={draft.dayOfWeek}
				/>
			)}
			<div className="flex flex-col gap-2 rounded-[14px] border border-white/7 bg-black/18 p-3">
				{preview ? (
					<>
						<p className="m-0 flex items-center gap-1.5 text-[12.5px] font-bold text-[#c4c4d2]">
							<LuRepeat2 aria-hidden="true" className="size-[13px]" />
							{preview.cadence}
						</p>
						{preview.dates.length ? (
							<div className="flex flex-wrap gap-1.5">
								<span className="self-center text-[12.5px] text-[#8b8b9e]">Próximas:</span>
								{preview.dates.map(date => (
									<span
										className="inline-flex h-6 items-center rounded-full border border-white/10 bg-white/4 px-[9px] text-[11.5px] font-semibold text-[#e4e4ee] tabular-nums"
										key={date}
									>
										{date}
									</span>
								))}
							</div>
						) : null}
					</>
				) : null}
				<p className="m-0 text-[12.5px] leading-[1.45] text-pretty text-[#8b8b9e]">
					Geração automática na data agendada. Datas futuras são previsões. Em meses menores, usamos
					último dia disponível.
				</p>
			</div>
		</div>
	);
}
