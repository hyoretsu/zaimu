import { type ReactNode, useState } from "react";
import {
	LuArrowDownLeft,
	LuArrowLeftRight,
	LuArrowUpRight,
	LuCheck,
	LuChevronDown,
	LuChevronUp,
	LuCircleAlert,
	LuClock3,
	LuLandmark,
	LuLink,
	LuPencil,
	LuShieldOff,
} from "react-icons/lu";
import {
	AssociateImportedRecurrenceDialog,
	type PendingImportRecurrence,
} from "@/components/recurrences/AssociateImportedRecurrenceDialog";
import { TransactionBadges, useTransactionBadges } from "@/components/transactions";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { AuroraTile } from "@/components/ui/GlassDialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import type { Transaction, TransactionImportItem } from "@/lib/api";
import { formatLocalTime } from "@/lib/date";
import { formatDebtSplitBadge } from "@/lib/debt-split";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { getTransactionTitle } from "@/lib/transaction-title";
import { cn } from "@/lib/utils";
import { TransferSuggestionActions } from "./TransferSuggestionActions";

/** Account, store, debt and tag chips drawn as the review's 24px pills. */
const pillChip =
	"h-6 max-w-[280px] gap-[5px] rounded-full px-[9px] text-[11.5px] font-medium sm:h-6 sm:max-w-[280px] sm:gap-[5px] sm:rounded-full sm:px-[9px] sm:text-[11.5px] [&_svg]:size-[11px] sm:[&_svg]:size-[11px]";

function IconAction({
	disabled,
	icon,
	label,
	onClick,
	tooltip = label,
}: {
	disabled?: boolean;
	icon: ReactNode;
	label: string;
	onClick: () => void;
	tooltip?: string;
}) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Button
					aria-label={label}
					disabled={disabled}
					onClick={onClick}
					size="icon-md"
					type="button"
					variant="outline"
				>
					{icon}
				</Button>
			</TooltipTrigger>
			<TooltipContent>{tooltip}</TooltipContent>
		</Tooltip>
	);
}

/** Brief confirmation left in place of an item once its approval is registered. */
export function ImportReviewApprovedItem({ title }: { title: string }) {
	return (
		<div
			className="flex [animation:zgRise_.3s_ease_both] items-center gap-3 bg-[rgba(52,211,153,.08)] px-4 py-3.5"
			role="status"
		>
			<span
				aria-hidden="true"
				className="grid size-8 shrink-0 [animation:zgOkPop_.45s_cubic-bezier(.2,1.6,.4,1)_both] place-items-center rounded-full bg-[linear-gradient(160deg,#34d399,#059669)] text-white"
				data-no-icon-motion
			>
				<LuCheck className="size-4" strokeWidth={2.6} />
			</span>
			<p className="m-0 min-w-0 flex-1 truncate text-sm font-semibold text-[#d1fae5]">{title}</p>
			<span className="text-[12.5px] font-bold text-[#6ee7b7]">Aprovada</span>
		</div>
	);
}

/** One imported transaction: a full card with chips and actions, or a compact row once minimized. */
export function ImportReviewTransactionItem({
	accountNames,
	aiSuggestions,
	collapsed,
	disabled,
	importId,
	isIgnoringDuplicate,
	item,
	mobile,
	onApprove,
	onCollapsedChange,
	onEdit,
	onIgnoreDuplicate,
	onRecurrenceChange,
	onResolveDuplicate,
	onViewTransferSuggestion,
	pending = false,
	recurrence,
	transaction,
}: {
	accountNames: Map<string, string>;
	aiSuggestions?: ReactNode;
	collapsed: boolean;
	disabled: boolean;
	importId?: string;
	isIgnoringDuplicate: boolean;
	item: TransactionImportItem;
	mobile: boolean;
	onApprove: () => void;
	onCollapsedChange: (collapsed: boolean) => void;
	onEdit: () => void;
	onIgnoreDuplicate: () => void;
	onRecurrenceChange: (recurrence: PendingImportRecurrence) => void;
	onResolveDuplicate: () => void;
	onViewTransferSuggestion: (suggestion: TransactionImportItem["transferSuggestions"][number]) => void;
	pending?: boolean;
	recurrence?: PendingImportRecurrence;
	transaction: Transaction;
}) {
	const [associating, setAssociating] = useState(false);
	const badges = useTransactionBadges(transaction);
	const title = getTransactionTitle(transaction);
	const amount = `${
		Number(transaction.amount) === 0
			? ""
			: transaction.type === "INCOME"
				? "+"
				: transaction.type === "EXPENSE"
					? "−"
					: ""
	}${createCurrencyFormatter(transaction.bookingCurrency ?? "BRL").format(Number(transaction.amount))}`;
	const amountColor = transaction.type === "INCOME" ? "text-[#34d399]" : "text-[#fb7185]";
	const TypeIcon =
		transaction.type === "INCOME"
			? LuArrowDownLeft
			: transaction.type === "TRANSFER"
				? LuArrowLeftRight
				: LuArrowUpRight;
	const expandLabel = `Expandir ${title}`;
	const collapseLabel = `Minimizar ${title}`;
	const time = formatLocalTime(item.time);
	const blocked = disabled || isIgnoringDuplicate;

	if (collapsed) {
		return (
			<div className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
				<span
					aria-hidden="true"
					className={cn(
						"flex size-9 shrink-0 items-center justify-center rounded-[11px] border border-white/10 bg-white/4 shadow-[inset_0_1px_0_rgba(255,255,255,.08)]",
						amountColor,
					)}
				>
					<LuLandmark className="size-[15px]" />
				</span>
				<div className="min-w-0">
					<p className="m-0 truncate text-sm font-semibold text-[#f4f4f8]">{title}</p>
					<span aria-live="polite" className="text-xs text-[#8b8b9e]">
						{pending ? "Processando..." : "Pendente de aprovação"}
					</span>
				</div>
				<div className="flex items-center gap-2.5">
					<p className={cn("m-0 text-sm font-bold whitespace-nowrap tabular-nums", amountColor)}>
						{amount}
					</p>
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								aria-expanded={false}
								aria-label={expandLabel}
								onClick={() => onCollapsedChange(false)}
								size="icon-sm"
								type="button"
								variant="outline"
							>
								<LuChevronDown aria-hidden="true" className="size-3.5" />
							</Button>
						</TooltipTrigger>
						<TooltipContent>{expandLabel}</TooltipContent>
					</Tooltip>
				</div>
			</div>
		);
	}

	return (
		<>
			<div
				className="grid grid-cols-[40px_minmax(0,1fr)_auto] gap-3 p-4 transition-opacity"
				style={{ opacity: pending ? 0.65 : 1 }}
			>
				<AuroraTile size={40}>
					<TypeIcon className="size-[18px]" />
				</AuroraTile>
				<div className="flex min-w-0 flex-col gap-2.5">
					<p className="m-0 flex min-h-10 items-center text-[15px] leading-[1.3] font-bold [overflow-wrap:anywhere] text-[#f4f4f8]">
						{title}
					</p>
					<TransferSuggestionActions
						accountNames={accountNames}
						disabled={blocked}
						mobile={mobile}
						onView={onViewTransferSuggestion}
						suggestions={item.transferSuggestions}
					/>
					{aiSuggestions}
					<div className="flex flex-wrap items-center gap-1.5">
						{time ? (
							<Chip className="tabular-nums" tone="muted">
								<LuClock3 aria-hidden="true" className="size-[11px]" />
								{time}
							</Chip>
						) : null}
						{recurrence ? (
							<Chip tone="neutral">
								<LuLink aria-hidden="true" className="size-[11px]" />
								{recurrence.name}
							</Chip>
						) : null}
						{item.duplicateReason ? (
							<Chip tone="warning">
								<LuCircleAlert aria-hidden="true" className="size-[11px]" />
								Possível duplicata
							</Chip>
						) : null}
						{item.isReconciled ? (
							<Chip tone="positive">
								<LuCheck aria-hidden="true" className="size-[11px]" />
								Conciliada
							</Chip>
						) : null}
						<TransactionBadges
							accounts={badges.accounts}
							appearance="glass"
							chipClassName={pillChip}
							creditCardPayment={badges.creditCardPayment}
							debtPersonName={formatDebtSplitBadge(transaction.debtSplit)}
							detachedLabel={badges.detachedLabel}
							storeName={transaction.storeName}
							tags={badges.tags}
						/>
					</div>
				</div>
				<p
					className={cn(
						"m-0 flex min-h-10 items-center self-start text-base font-extrabold whitespace-nowrap tabular-nums",
						amountColor,
					)}
				>
					{amount}
				</p>
				<div className="col-span-full flex flex-wrap items-center justify-end gap-1.5 border-t border-dashed border-white/7 pt-3">
					{importId &&
					!item.duplicateReason &&
					!item.duplicates.length &&
					["INCOME", "EXPENSE", "TRANSFER"].includes(transaction.type) ? (
						<IconAction
							disabled={disabled}
							icon={<LuLink aria-hidden="true" className="size-[15px]" />}
							label={recurrence ? "Alterar recorrência" : "Associar a recorrência"}
							onClick={() => setAssociating(true)}
						/>
					) : null}
					{item.duplicates.length ? (
						<Button
							className="border-[rgba(251,191,36,.4)] bg-[rgba(251,191,36,.1)] text-[#fde68a] hover:border-[rgba(251,191,36,.55)] hover:bg-[rgba(251,191,36,.16)]"
							disabled={blocked}
							onClick={onResolveDuplicate}
							size="md"
							type="button"
							variant="outline"
						>
							<LuCircleAlert aria-hidden="true" className="size-3.5" />
							Resolver duplicata
						</Button>
					) : null}
					{item.duplicateReason ? (
						<Button
							disabled={blocked}
							onClick={onIgnoreDuplicate}
							size="md"
							type="button"
							variant="outline"
						>
							<LuShieldOff aria-hidden="true" className="size-3.5" />
							Ignorar alerta
						</Button>
					) : null}
					<IconAction
						disabled={blocked}
						icon={<LuPencil aria-hidden="true" className="size-[15px]" />}
						label="Editar"
						onClick={onEdit}
					/>
					<IconAction
						icon={<LuChevronUp aria-hidden="true" className="size-[15px]" />}
						label={collapseLabel}
						onClick={() => onCollapsedChange(true)}
						tooltip="Minimizar"
					/>
					{item.duplicateReason ? null : (
						<Button disabled={disabled} onClick={onApprove} size="md" type="button">
							{pending ? (
								<CatSpinner size={18} />
							) : (
								<LuCheck aria-hidden="true" className="size-[15px]" />
							)}
							{pending ? "Aprovando…" : "Aprovar"}
						</Button>
					)}
				</div>
			</div>
			{associating && importId ? (
				<AssociateImportedRecurrenceDialog
					date={transaction.date}
					onOpenChange={setAssociating}
					onSelect={onRecurrenceChange}
					target={{ ...transaction, id: item.id, kind: "TRANSACTION" }}
				/>
			) : null}
		</>
	);
}
