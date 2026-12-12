import type { ReactNode } from "react";
import {
	LuCalendarClock,
	LuCheck,
	LuCircleAlert,
	LuFlag,
	LuHandshake,
	LuPause,
	LuPencil,
	LuPlay,
	LuRepeat2,
	LuSettings2,
	LuTrash2,
} from "react-icons/lu";
import { isForeign, isReadOnly, useOwnerAccent } from "@/components/sharing";
import { useOwnerName } from "@/components/sharing/use-owner-name";
import { TransactionBadges } from "@/components/transactions/TransactionListItem/TransactionBadges";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { AuroraTile } from "@/components/ui/GlassDialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { formatLocalDate } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { cn } from "@/lib/utils";
import { isRecurrenceEnded } from "./recurrence-dates";
import { formatRecurrenceStartDate, getRecurrenceScheduleSummary } from "./recurrence-schedule";
import { formatNextOccurrence, isNextOccurrenceSoon } from "./recurring-groups";
import {
	directionVisuals,
	recurringAmberChip,
	recurringChip,
	recurringDangerChip,
	recurringIconButton,
	recurringSharedChip,
} from "./recurring-styles";
import type { RecurringListItemData } from "./types";
import { movementLabels, scheduleLabel } from "./unified-types";

const rowButton = cn(recurringIconButton, "size-[34px]");

function RowIconButton({
	children,
	disabled,
	label,
	onClick,
}: {
	children: ReactNode;
	disabled: boolean;
	label: string;
	onClick: () => void;
}) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<button
					aria-label={label}
					className={rowButton}
					disabled={disabled}
					onClick={onClick}
					type="button"
				>
					{children}
				</button>
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

/** Owner chip and colored edge of a recurrence shared by someone else. */
function ForeignOwner({ access, ownerId }: { access: "EDIT" | "OWNER" | "VIEW"; ownerId: string }) {
	const name = useOwnerName(ownerId);
	const accent = useOwnerAccent();
	return (
		<>
			<span
				aria-hidden="true"
				className={cn("absolute inset-y-0 left-0 border-l-4", accent(ownerId).stripe)}
			/>
			<span className={recurringSharedChip}>
				<span className="truncate">{name}</span>
				<span>· {access === "EDIT" ? "pode editar" : "somente leitura"}</span>
			</span>
		</>
	);
}

/** One recurrence: direction tile, schedule, accounts, store, tags, debt split, amount, next date and actions. */
export function RecurringListItem({
	busyLabel,
	deleting,
	first = false,
	item,
	nextDate,
	onAdvance,
	onDelete,
	onEdit,
	onToggle,
	today,
	toggling,
}: {
	/** Text beside the spinner while the row is busy, e.g. "Pausando…". */
	busyLabel?: string;
	deleting: boolean;
	/** The first row of a card has no top border. */
	first?: boolean;
	item: RecurringListItemData;
	/** Next scheduled date (yyyy-MM-dd), shown beside the amount. */
	nextDate?: string;
	onAdvance?: () => void;
	onDelete: () => void;
	onEdit: () => void;
	onToggle: () => void;
	today?: string;
	toggling: boolean;
}) {
	const hasEnded = isRecurrenceEnded(item.endDate);
	const needsConfiguration = Boolean(item.recurrence?.needsConfiguration);
	const busy = toggling || deleting;
	const readOnly = isReadOnly(item);
	const formatter = createCurrencyFormatter(item.recurrence?.currency ?? "BRL");
	const visual = directionVisuals[item.direction];
	const DirectionIcon = visual.icon;
	const scheduleSummary = getRecurrenceScheduleSummary(
		item.unit ?? "MONTH",
		item.startDate,
		item.dayOfMonth ?? null,
		item.dayOfWeek,
	);
	const canAdvance = Boolean(onAdvance) && item.active && !hasEnded && !needsConfiguration;
	const accounts = [
		...(item.accountName
			? [{ id: item.financialAccountId ?? "account", name: item.accountName, type: item.accountType }]
			: []),
		...(item.direction === "TRANSFER" && item.destinationName
			? [{ id: "destination", name: item.destinationName, type: item.destinationAccountType }]
			: []),
	];
	const debtParticipants = item.debtSplit?.participants
		.map(participant => `${participant.debtPersonName}: ${formatter.format(participant.amount)}`)
		.join(" · ");

	return (
		<div
			className={cn(
				"relative grid grid-cols-[40px_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2.5 p-3.5 transition-colors [contain-intrinsic-size:auto_96px] [content-visibility:auto] hover:bg-white/2 lg:grid-cols-[44px_minmax(0,1fr)_auto_auto] lg:gap-x-4 lg:px-[18px] lg:py-4",
				!first && "border-t border-white/6",
				needsConfiguration && "bg-[rgba(251,113,133,.05)]",
				(!item.active || hasEnded) && "opacity-[.62]",
			)}
		>
			<AuroraTile className="lg:hidden" size={40}>
				<DirectionIcon className="size-[17px]" style={{ color: visual.color }} />
			</AuroraTile>
			<AuroraTile className="max-lg:hidden" size={44}>
				<DirectionIcon className="size-[18px]" style={{ color: visual.color }} />
			</AuroraTile>
			<div className="flex min-w-0 flex-col gap-1.5">
				<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
					<p className="m-0 max-w-full min-w-0 truncate text-[15px] leading-[22px] font-bold text-[#f4f4f8] lg:text-base">
						{item.title}
					</p>
					<span className={recurringChip}>{movementLabels[item.movement ?? item.direction]}</span>
					{needsConfiguration ? (
						<span className={recurringDangerChip}>
							<LuCircleAlert aria-hidden="true" />
							Configuração pendente
						</span>
					) : null}
					{item.direction === "TRANSFER" ? (
						<span className="text-xs text-[#8b8b9e]">Entre contas próprias</span>
					) : null}
					{item.active ? null : (
						<span className={recurringChip}>
							<LuPause aria-hidden="true" className="size-3" />
							Pausada
						</span>
					)}
					{hasEnded ? (
						<span className={recurringChip}>
							<LuFlag aria-hidden="true" className="size-3" />
							Encerrada
						</span>
					) : null}
				</div>
				<p className="m-0 flex min-w-0 items-start gap-1.5 text-[12.5px] leading-[18px] text-[#8b8b9e]">
					<LuRepeat2 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
					<span className="min-w-0">
						{scheduleLabel(item.unit ?? "MONTH", item.interval ?? 1)}
						{scheduleSummary ? ` · ${scheduleSummary}` : ""}
						{item.movement === "CARD_PURCHASE" && (item.recurrence?.installments ?? 1) > 1
							? ` · ${item.recurrence!.installments} parcelas por compra`
							: ""}
						{item.startDate
							? ` · inicia em ${formatRecurrenceStartDate(item.unit ?? "MONTH", item.startDate)}`
							: ""}
						{item.endDate ? ` · até ${formatLocalDate(item.endDate)}` : ""}
					</span>
				</p>
				<div className="flex min-w-0 flex-wrap items-center gap-1.5">
					<TransactionBadges
						accounts={accounts}
						appearance="glass"
						storeName={item.storeName}
						tags={item.tags}
					/>
					{debtParticipants ? (
						<span className={recurringAmberChip}>
							<LuHandshake aria-hidden="true" />
							<span className="truncate">
								<span className="text-[#d6b25e]">Dívida</span> {debtParticipants}
							</span>
						</span>
					) : null}
					{isForeign(item) ? <ForeignOwner access={item.access} ownerId={item.ownerId} /> : null}
				</div>
			</div>
			<div className="flex flex-col items-end gap-1.5 text-right">
				<p
					className="m-0 text-[15px] leading-6 font-bold whitespace-nowrap tabular-nums lg:text-base"
					style={{ color: item.direction === "TRANSFER" ? "#e4e4ee" : visual.color }}
				>
					{item.direction === "INCOME" ? "+" : item.direction === "EXPENSE" ? "−" : ""}
					{formatter.format(item.amount)}
				</p>
				{nextDate && today && item.active && !hasEnded ? (
					<span
						className={cn(
							isNextOccurrenceSoon(nextDate, today) ? recurringAmberChip : recurringChip,
							"tabular-nums",
						)}
					>
						<LuCalendarClock aria-hidden="true" className="size-3" />
						{formatNextOccurrence(nextDate, today)}
					</span>
				) : null}
			</div>
			{readOnly ? null : (
				<div className="col-span-full flex flex-wrap items-center justify-end gap-1.5 border-t border-dashed border-white/8 pt-2.5 lg:col-span-1 lg:border-0 lg:pt-0">
					{busy ? (
						<span
							className="mr-1 flex items-center gap-2 text-[12.5px] font-semibold text-[#a3a3b4]"
							role="status"
						>
							<CatSpinner size={20} />
							{busyLabel ?? "Processando…"}
						</span>
					) : null}
					{needsConfiguration ? (
						<button
							className="flex h-[34px] cursor-pointer items-center gap-1.5 rounded-[11px] border border-[rgba(251,113,133,.4)] bg-[rgba(251,113,133,.12)] px-3 text-[13px] font-semibold text-[#fecdd3] transition-colors hover:bg-[rgba(251,113,133,.2)] disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:size-3.5"
							disabled={busy}
							onClick={onEdit}
							type="button"
						>
							<LuSettings2 aria-hidden="true" />
							Configurar
						</button>
					) : null}
					{canAdvance ? (
						<RowIconButton disabled={busy} label="Adiantar para hoje" onClick={onAdvance!}>
							<LuCalendarClock aria-hidden="true" />
						</RowIconButton>
					) : null}
					<RowIconButton disabled={busy} label="Editar recorrência" onClick={onEdit}>
						<LuPencil aria-hidden="true" />
					</RowIconButton>
					{hasEnded ? null : (
						<RowIconButton
							disabled={busy}
							label={item.active ? "Pausar recorrência" : "Retomar recorrência"}
							onClick={onToggle}
						>
							{item.active ? <LuPause aria-hidden="true" /> : <LuPlay aria-hidden="true" />}
						</RowIconButton>
					)}
					<ConfirmActionButton
						aria-label="Excluir recorrência"
						className={cn(
							rowButton,
							"text-[#f4f4f8] hover:border-[rgba(251,113,133,.35)] hover:bg-[rgba(251,113,133,.16)] hover:text-[#fecdd3]",
						)}
						confirmation={`Excluir ${item.title} permanentemente?`}
						confirmChildren={<LuCheck aria-hidden="true" />}
						disabled={busy}
						onConfirm={onDelete}
						size="icon-sm"
						variant="ghost"
					>
						<LuTrash2 aria-hidden="true" />
					</ConfirmActionButton>
				</div>
			)}
		</div>
	);
}
