import { LuCalendarClock, LuPencil, LuShoppingCart, LuTrash2, LuWalletCards } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { AppBadge } from "@/components/ui/AppBadge";
import { Button } from "@/components/ui/Button";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import type { DebtEvent } from "@/lib/api";
import { useModalRecoveryStore } from "@/lib/background-modal-actions";
import { formatLocalDate, formatLocalTime } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { useCacheIdentity } from "@/lib/query-cache";
import {
	getDebtEventCreatorLabel,
	getDebtEventInstallmentLabel,
	getDebtEventKindLabel,
	getDebtEventLabel,
} from "./debt-event";

export function DebtEventItem({
	effectLabel,
	event,
	ownerView = false,
	personId,
	personPending,
	onEditEvent,
	onDeleteEvent,
}: {
	effectLabel?: string;
	event: DebtEvent;
	/** The event belongs to another account's ledger. */
	ownerView?: boolean;
	personId: string;
	personPending: boolean;
	onEditEvent: (event: DebtEvent, personId: string) => void;
	onDeleteEvent: (id: string) => void;
}) {
	const identity = useCacheIdentity();
	const pending = useModalRecoveryStore(state => state.pending);
	const installmentLabel = getDebtEventInstallmentLabel(event);
	// The server decides who may change a manual debt; local guest data has no flag and is always the user's.
	const editable = event.kind === "ORIGIN" && (event.canEdit ?? event.createdByMe);
	return (
		<div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-xl border p-3 [contain-intrinsic-size:auto_96px] [content-visibility:auto]">
			<div className="text-muted-foreground">
				{event.kind === "PURCHASE" ? <LuShoppingCart /> : <LuWalletCards />}
			</div>
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm font-medium">{getDebtEventLabel(event)}</p>
				<p className="text-muted-foreground text-xs">
					{event.date ? formatLocalDate(event.date) : ""}
					{formatLocalTime(event.time) ? ` · ${formatLocalTime(event.time)}` : ""}
					{event.date || event.time ? " · " : ""}
					{getDebtEventCreatorLabel(event, ownerView)}
				</p>
				{installmentLabel ? (
					<p className="text-muted-foreground text-xs">{installmentLabel}</p>
				) : null}
				<ul aria-label="Detalhes do lançamento" className="mt-1.5 flex list-none flex-wrap gap-1.5">
					<li>
						<AppBadge variant="outline">{getDebtEventKindLabel(event)}</AppBadge>
					</li>
					{event.dueDate ? (
						<li>
							<AppBadge variant="outline">
								<LuCalendarClock aria-hidden="true" />
								<span>
									<span className="text-muted-foreground">Vence</span>{" "}
									{formatLocalDate(event.dueDate)}
								</span>
							</AppBadge>
						</li>
					) : null}
				</ul>
			</div>
			<div className="text-right">
				<strong className={event.effect >= 0 ? "text-emerald-600" : "text-rose-600"}>
					{createCurrencyFormatter(event.currency ?? "BRL").format(Math.abs(event.effect))}
				</strong>
				{effectLabel ? <p className="text-muted-foreground text-sm">{effectLabel}</p> : null}
			</div>
			{editable ? (
				<ActionGroup className="col-span-3 border-t pt-2">
					{editable ? (
						<Button
							aria-label="Editar lançamento"
							className="cursor-pointer"
							disabled={personPending || !!pending[`${identity}:debt-event:${event.id}`]}
							onClick={() => onEditEvent(event, personId)}
							size="icon"
							type="button"
							variant="outline"
						>
							<LuPencil />
						</Button>
					) : null}
					{editable ? (
						<ConfirmActionButton
							aria-label="Excluir lançamento"
							className="cursor-pointer"
							confirmation="Excluir este lançamento?"
							disabled={personPending || !!pending[`${identity}:debt-event:${event.id}`]}
							onConfirm={() => onDeleteEvent(event.id)}
							size="icon"
							variant="destructive"
						>
							<LuTrash2 />
						</ConfirmActionButton>
					) : null}
				</ActionGroup>
			) : null}
		</div>
	);
}
