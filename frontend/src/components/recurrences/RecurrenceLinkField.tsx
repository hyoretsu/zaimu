import { useQuery } from "@tanstack/react-query";
import type { RecurrenceAssociationTarget } from "@zaimu/finance/recurrence";
import { lazy, Suspense, useState } from "react";
import { LuChevronRight, LuLink, LuRepeat, LuUnlink } from "react-icons/lu";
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
	appearance = "default",
	current,
	date,
	disabled,
	onChange,
	target,
	value,
}: {
	/** `flow` matches the dark step dialogs (new purchase and new transaction). */
	appearance?: "default" | "flow";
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
	const dialog = open && (
		<Suspense fallback={null}>
			<AssociateRecurrenceDialog
				allowCover
				appearance={appearance}
				deferredNote="O vínculo será gravado quando o lançamento for salvo. "
				deferredToast="Recorrência definida. Salve o lançamento para gravar o vínculo."
				initialDate={linked?.date ?? date}
				initialRecurrenceId={value ? value.recurrenceId : current?.recurrenceId}
				onAssociate={(selection: RecurrenceLinkSelection) => onChange(selection)}
				onOpenChange={setOpen}
				target={detached}
			/>
		</Suspense>
	);
	const linkedText = linked
		? `${linked.name}${linked.date ? ` · ${formatLocalDate(linked.date)}` : ""}`
		: "";
	if (appearance === "flow")
		return (
			<div
				className="flex min-w-0 items-center gap-2 rounded-2xl p-1.5 pr-2"
				style={{
					background: linked ? "oklch(0.55 0.21 285 / .1)" : "rgba(255,255,255,.03)",
					border: `1px solid ${linked ? "oklch(0.7 0.18 285 / .45)" : "rgba(255,255,255,.07)"}`,
					transition: "background .25s, border-color .25s",
				}}
			>
				<button
					aria-label={linked ? `Alterar recorrência: ${linkedText}` : "Associar a uma recorrência"}
					className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl p-1.5 text-left disabled:cursor-not-allowed disabled:opacity-50"
					disabled={disabled}
					onClick={() => setOpen(true)}
					type="button"
				>
					<span
						aria-hidden="true"
						className="flex size-[38px] shrink-0 items-center justify-center rounded-xl"
						style={{ background: "#a78bfa24", color: "#a78bfa" }}
					>
						{linked ? <LuRepeat className="size-[18px]" /> : <LuLink className="size-[18px]" />}
					</span>
					<span className="flex min-w-0 flex-1 flex-col gap-0.5">
						<span className="text-sm font-bold text-[#f4f4f8]">Recorrência</span>
						<span className="truncate text-xs text-[#8b8b9e]">
							{linked ? linkedText : "Associar a uma conta fixa ou assinatura"}
						</span>
					</span>
					{linked ? null : (
						<LuChevronRight aria-hidden="true" className="size-4 shrink-0 text-[#8b8b9e]" />
					)}
				</button>
				{linked ? (
					<button
						className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[11px] border border-white/10 px-2.5 text-[13px] font-semibold text-[#c4c4d2] transition-colors hover:bg-white/6 disabled:cursor-not-allowed disabled:opacity-50"
						disabled={disabled}
						onClick={() => onChange(current ? null : undefined)}
						type="button"
					>
						<LuUnlink aria-hidden="true" className="size-3.5" />
						Remover
					</button>
				) : null}
				{dialog}
			</div>
		);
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
						{linkedText}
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
			{dialog}
		</div>
	);
}
