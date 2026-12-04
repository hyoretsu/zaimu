import type { RecurrenceAssociationTarget } from "@zaimu/finance/recurrence";
import { lazy, Suspense } from "react";
import type { Transaction } from "@/lib/api";

const AssociateRecurrenceDialog = lazy(() => import("./AssociateRecurrenceDialog"));

export interface PendingImportRecurrence {
	/** Only set by create/edit modals; imports link a single occurrence. */
	coverUnit?: "WEEK" | "MONTH" | "YEAR";
	date: string;
	name: string;
	recurrenceId: string;
	/** What approving the item will copy from the recurrence, so the row can preview it. */
	preview: Pick<Transaction, "debtSplit" | "storeName" | "tags">;
}

/** Fields of an item edited by hand: the recurrence never replaces them. */
export type EditedImportFields = readonly string[] | undefined;

/** Row data as it will look after approval: name, store, tags and debt split come from the recurrence unless edited. */
export function withRecurrencePreview(
	transaction: Transaction,
	recurrence?: PendingImportRecurrence,
	edited?: EditedImportFields,
): Transaction {
	if (!recurrence) return transaction;
	const keep = (field: "debtSplit" | "storeName" | "tags") =>
		edited?.includes(field) ? {} : { [field]: recurrence.preview[field] };
	return {
		...transaction,
		...keep("debtSplit"),
		...keep("storeName"),
		...keep("tags"),
		description: edited?.includes("description") ? transaction.description : recurrence.name,
	};
}

/** Records the chosen recurrence on the pending item; the link is only saved when the item is approved. */
export function AssociateImportedRecurrenceDialog({
	target,
	date,
	onOpenChange,
	onSelect,
}: {
	target: RecurrenceAssociationTarget;
	date: string;
	onOpenChange: (open: boolean) => void;
	onSelect: (recurrence: PendingImportRecurrence) => void;
}) {
	return (
		<Suspense fallback={null}>
			<AssociateRecurrenceDialog
				initialDate={date}
				onAssociate={onSelect}
				onOpenChange={onOpenChange}
				target={target}
			/>
		</Suspense>
	);
}
