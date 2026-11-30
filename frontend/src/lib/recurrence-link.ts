import { dataService } from "@/lib/dataService";

/** A recurrence period the user picked inside a create/edit modal; saved together with the record. */
export interface RecurrenceLinkSelection {
	/** Reference period coarser than the schedule: the record settles every open occurrence inside it. */
	coverUnit?: "WEEK" | "MONTH" | "YEAR";
	date: string;
	name: string;
	recurrenceId: string;
}

/** The link a record already has. */
export interface RecurrenceLinkCurrent {
	date?: string | null;
	recurrenceId: string;
}

/** `undefined` keeps the saved link, `null` removes it and a selection replaces it. */
export type RecurrenceLinkChange = RecurrenceLinkSelection | null | undefined;

/** Applies the change picked in a modal once the record exists: unlinks the old period, then links the new one. */
export async function applyRecurrenceLink({
	change,
	current,
	kind,
	recordId,
}: {
	change: RecurrenceLinkChange;
	current?: RecurrenceLinkCurrent | null;
	kind: "PURCHASE" | "TRANSACTION";
	recordId: string;
}) {
	if (change === undefined) return;
	const same =
		change !== null &&
		!change.coverUnit &&
		current?.recurrenceId === change.recurrenceId &&
		current.date?.slice(0, 10) === change.date;
	if (same) return;
	if (current?.recurrenceId)
		await dataService.recurrences.disassociate(current.recurrenceId, { kind, recordId });
	if (change)
		await dataService.recurrences.associate(change.recurrenceId, {
			coverUnit: change.coverUnit,
			date: change.date,
			kind,
			recordId,
		});
}
