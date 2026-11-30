import { useQuery } from "@tanstack/react-query";
import type { RecurrenceAssociationTarget } from "@zaimu/finance/recurrence";
import { lazy, Suspense, useState } from "react";
import { LuLink, LuRepeat, LuUnlink } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { dataService } from "@/lib/dataService";
import { formatLocalDate } from "@/lib/date";
import { getCurrentCacheIdentity, queryKeys } from "@/lib/query-cache";
import type {
	RecurrenceLinkChange,
	RecurrenceLinkCurrent,
	RecurrenceLinkSelection,
} from "@/lib/recurrence-link";

const AssociateRecurrenceDialog = lazy(() => import("./AssociateRecurrenceDialog"));

/**
 * Recurrence button for create/edit modals. Nothing is saved here: the parent keeps `value` and applies it
 * with `applyRecurrenceLink` after the record itself is saved.
 */
export function RecurrenceLinkField({
	current,
	date,
	disabled,
	onChange,
	target,
	value,
}: {
	/** The link the record has today (edit only). */
	current?: RecurrenceLinkCurrent | null;
	/** Date proposed for the occurrence period. */
	date: string;
	disabled?: boolean;
	onChange: (change: RecurrenceLinkChange) => void;
	/** Record being edited (or the owner reference when creating, with an empty `id`). */
	target: RecurrenceAssociationTarget;
	value: RecurrenceLinkChange;
}) {
	const [open, setOpen] = useState(false);
	const identity = getCurrentCacheIdentity();
	const recurrences = useQuery({
		enabled: Boolean(identity) && Boolean(current) && value === undefined,
		queryFn: () => dataService.recurrences.getAll(),
		queryKey: queryKeys.recurring.all(identity!),
	});
	const linked: { date?: string | null; name: string } | null =
		value === undefined
			? current
				? {
						date: current.date,
						name:
							recurrences.data?.find(item => item.id === current.recurrenceId)?.name ??
							"Recorrência",
					}
				: null
			: value;
	const detached: RecurrenceAssociationTarget = {
		...target,
		recurrenceId: null,
		recurrenceOccurrenceDate: null,
	};
	return (
		<div className="flex flex-wrap items-center gap-2 px-1">
			<Button
				className="cursor-pointer disabled:cursor-not-allowed"
				disabled={disabled}
				onClick={() => setOpen(true)}
				type="button"
				variant="outline"
			>
				{linked ? <LuRepeat /> : <LuLink />}
				{linked ? "Alterar recorrência" : "Recorrência"}
			</Button>
			{linked && (
				<>
					<span className="text-muted-foreground min-w-0 flex-1 truncate text-sm">
						{linked.name}
						{linked.date ? ` · ${formatLocalDate(linked.date)}` : ""}
					</span>
					<Button
						className="cursor-pointer disabled:cursor-not-allowed"
						disabled={disabled}
						onClick={() => onChange(current ? null : undefined)}
						type="button"
						variant="outline"
					>
						<LuUnlink />
						Remover
					</Button>
				</>
			)}
			{open && (
				<Suspense fallback={null}>
					<AssociateRecurrenceDialog
						allowCover
						deferredNote="O vínculo será gravado quando o lançamento for salvo. "
						deferredToast="Recorrência definida. Salve o lançamento para gravar o vínculo."
						initialDate={linked?.date ?? date}
						initialRecurrenceId={value ? value.recurrenceId : current?.recurrenceId}
						onAssociate={(selection: RecurrenceLinkSelection) => onChange(selection)}
						onOpenChange={setOpen}
						target={detached}
					/>
				</Suspense>
			)}
		</div>
	);
}
