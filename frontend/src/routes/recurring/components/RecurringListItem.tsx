import { HiArrowDown, HiArrowUp, HiCheck, HiPause, HiPencil, HiPlay, HiTrash } from "react-icons/hi2";
import { LuCalendarClock } from "react-icons/lu";
import { TransactionListItem } from "@/components/transactions";
import type { ItemAction } from "@/components/transactions/TransactionListItem/ItemActions";
import { AppBadge } from "@/components/ui/AppBadge";
import type { Transaction } from "@/lib/api";
import { formatLocalDate } from "@/lib/date";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { cn } from "@/lib/utils";
import { isRecurrenceEnded } from "./recurrence-dates";
import { formatRecurrenceStartDate, getRecurrenceScheduleSummary } from "./recurrence-schedule";
import type { RecurringListItemData } from "./types";
import { movementLabels, scheduleLabel } from "./unified-types";

export function RecurringListItem({
	deleting,
	item,
	onAdvance,
	onDelete,
	onEdit,
	onToggle,
	toggling,
}: {
	deleting: boolean;
	item: RecurringListItemData;
	onAdvance?: () => void;
	onDelete: () => void;
	onEdit: () => void;
	onToggle: () => void;
	toggling: boolean;
}) {
	const isIncome = item.direction === "INCOME";
	const hasEnded = isRecurrenceEnded(item.endDate);
	const scheduleSummary = getRecurrenceScheduleSummary(
		item.unit ?? "MONTH",
		item.startDate,
		item.dayOfMonth ?? null,
		item.dayOfWeek,
	);
	const actionItems: ItemAction[] = [
		...(onAdvance && item.active && !hasEnded && !item.recurrence?.needsConfiguration
			? [
					{
						ariaLabel: "Adiantar para hoje",
						disabled: toggling || deleting,
						icon: <LuCalendarClock />,
						onClick: onAdvance,
						text: "Adiantar para hoje",
					},
				]
			: []),
		{
			ariaLabel: "Editar recorrência",
			disabled: toggling || deleting,
			icon: <HiPencil />,
			onClick: onEdit,
			text: "Editar",
		},
		...(!hasEnded
			? [
					{
						ariaLabel: item.active ? "Pausar recorrência" : "Retomar recorrência",
						disabled: toggling || deleting,
						icon: item.active ? <HiPause /> : <HiPlay />,
						onClick: onToggle,
						text: item.active ? "Pausar" : "Retomar",
					},
				]
			: []),
		{
			ariaLabel: "Excluir recorrência",
			color: "destructive",
			confirmation: `Excluir ${item.title} permanentemente?`,
			confirmIcon: <HiCheck />,
			disabled: toggling || deleting,
			icon: <HiTrash />,
			onConfirm: onDelete,
			text: "Excluir",
		},
	];
	const transaction: Transaction = {
		...(item.access && { access: item.access }),
		...(item.ownerId && { ownerId: item.ownerId }),
		amount: item.amount,
		bookingCurrency: item.recurrence?.currency ?? "BRL",
		createdAt: item.startDate,
		date: item.startDate,
		debtSplit: item.debtSplit,
		id: item.id,
		...(item.direction === "INCOME"
			? {
					destinationAccountType: item.accountType,
					destinationFinancialAccountId: item.financialAccountId,
					destinationName: item.accountName,
				}
			: {
					originAccountType: item.accountType,
					originFinancialAccountId: item.financialAccountId,
					originName: item.accountName,
				}),
		...(item.direction === "TRANSFER" && {
			destinationAccountType: item.destinationAccountType,
			destinationFinancialAccountId: item.recurrence?.destinationFinancialAccountId ?? undefined,
			destinationName: item.destinationName,
		}),
		storeName: item.storeName,
		tags: item.tags,
		type: item.direction,
	};

	return (
		<TransactionListItem
			actionItems={actionItems}
			amount={
				<p
					className={`font-bold whitespace-nowrap ${isIncome ? "text-emerald-600" : item.direction === "TRANSFER" ? "text-primary" : "text-rose-600"}`}
				>
					{isIncome ? "+" : item.direction === "TRANSFER" ? "" : "-"}
					{createCurrencyFormatter(item.recurrence?.currency ?? "BRL").format(item.amount)}
				</p>
			}
			className={cn(
				"[contain-intrinsic-size:auto_76px] [content-visibility:auto]",
				!item.active && "opacity-60",
			)}
			deleting={deleting || toggling}
			icon={
				<div
					className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${
						isIncome
							? "bg-emerald-500/10 text-emerald-600"
							: item.direction === "TRANSFER"
								? "bg-primary/10 text-primary"
								: "bg-rose-500/10 text-rose-600"
					}`}
				>
					{isIncome ? <HiArrowDown aria-hidden="true" /> : <HiArrowUp aria-hidden="true" />}
				</div>
			}
			metadataPrefix={
				<span className="text-muted-foreground text-xs">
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
			}
			showAccountBadge={Boolean(item.accountName)}
			title={
				<div className="flex min-w-0 flex-wrap items-center gap-2">
					<p className="w-fit max-w-full shrink-0 truncate leading-6 font-semibold">{item.title}</p>
					<AppBadge variant="outline">{movementLabels[item.movement ?? item.direction]}</AppBadge>
					{item.recurrence?.needsConfiguration && (
						<AppBadge variant="destructive">Configuração pendente</AppBadge>
					)}
					{item.direction === "TRANSFER" && (
						<span className="text-muted-foreground text-xs">Entre contas próprias</span>
					)}
					{!item.active && <AppBadge variant="secondary">Pausada</AppBadge>}
					{hasEnded && <AppBadge variant="secondary">Encerrada</AppBadge>}
				</div>
			}
			transaction={transaction}
		/>
	);
}
