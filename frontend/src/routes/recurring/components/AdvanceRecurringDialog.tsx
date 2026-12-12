import { useState } from "react";
import { LuCalendarClock } from "react-icons/lu";
import { Dialog, DialogBody } from "@/components/ui/Dialog";
import {
	glassDialogBody,
	GlassDialogContent,
	GlassDialogFooter,
	GlassDialogHeader,
	glassPrimaryButton,
	glassSecondaryButton,
} from "@/components/ui/GlassDialog";
import { TimeField } from "@/components/ui/TimeField";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { RecurringItemPreview } from "./RecurringItemPreview";
import type { RecurringListItemData } from "./types";

const timeSuggestions = ["08:00", "12:00", "18:00"];

export function AdvanceRecurringDialog({
	initialTime,
	item,
	pending,
	onAdvance,
	onOpenChange,
}: {
	initialTime?: string;
	item: RecurringListItemData;
	pending: boolean;
	onAdvance: (time?: string) => void;
	onOpenChange: (open: boolean) => void;
}) {
	const [time, setTime] = useState(initialTime ?? "");
	return (
		<Dialog onOpenChange={onOpenChange} open>
			<GlassDialogContent width={480}>
				<form
					className="flex min-h-0 min-w-0 flex-1 flex-col"
					onSubmit={event => {
						event.preventDefault();
						if (!pending) onAdvance(time || undefined);
					}}
				>
					<GlassDialogHeader
						closeDisabled={pending}
						description={`A próxima ocorrência de ${item.title} será lançada hoje. A agenda permanece igual, sem repetir o lançamento na data original.`}
						icon={<LuCalendarClock className="size-[18px]" />}
						title="Adiantar para hoje"
					/>
					<DialogBody className="m-0 min-h-0 flex-1">
						<div className={glassDialogBody}>
							<RecurringItemPreview item={item} />
							<TimeField
								description="Deixe vazio para lançar sem horário."
								disabled={pending}
								id="advance-recurrence-time"
								label="Horário"
								name="time"
								onValueChange={setTime}
								placeholder="14:30"
								value={time}
							/>
							<fieldset
								aria-label="Sugestões de horário"
								className="m-0 -mt-1 flex flex-wrap gap-1.5 border-0 p-0"
							>
								{timeSuggestions.map(suggestion => (
									<button
										aria-pressed={time === suggestion}
										className="inline-flex h-7 cursor-pointer items-center rounded-full border border-white/10 bg-white/4 px-[11px] text-[11.5px] font-semibold text-[#e4e4ee] tabular-nums transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-[oklch(0.7_0.18_285/.55)] aria-pressed:bg-[oklch(0.55_0.2_285/.22)] aria-pressed:text-white"
										disabled={pending}
										key={suggestion}
										onClick={() => setTime(suggestion)}
										type="button"
									>
										{suggestion}
									</button>
								))}
							</fieldset>
						</div>
					</DialogBody>
					<GlassDialogFooter>
						<button
							className={glassSecondaryButton}
							disabled={pending}
							onClick={() => onOpenChange(false)}
							type="button"
						>
							Cancelar
						</button>
						<button className={glassPrimaryButton} disabled={pending} type="submit">
							{pending ? (
								<CatSpinner size={22} />
							) : (
								<LuCalendarClock aria-hidden="true" className="size-4" />
							)}
							{pending ? "Adiantando ocorrência..." : "Adiantar para hoje"}
						</button>
					</GlassDialogFooter>
					{pending ? (
						<p className="sr-only" role="status">
							Adiantando ocorrência...
						</p>
					) : null}
				</form>
			</GlassDialogContent>
		</Dialog>
	);
}
