import { importedAnticipation, withoutImportedAnticipation } from "@zaimu/finance/imported-anticipation";
import { type ReactNode, useState } from "react";
import { LuCheck, LuCircleAlert, LuLink, LuLoaderCircle, LuPencil, LuTrash2, LuUndo2 } from "react-icons/lu";
import { CreditPurchaseListItem } from "@/components/credit-purchases";
import {
	AssociateImportedRecurrenceDialog,
	type PendingImportRecurrence,
	withRecurrencePreview,
} from "@/components/recurrences/AssociateImportedRecurrenceDialog";
import { ImportItemDateTime } from "@/components/transactions";
import { TransactionBadges } from "@/components/transactions/TransactionListItem/TransactionBadges";
import { AppBadge } from "@/components/ui/AppBadge";
import { Button } from "@/components/ui/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import type { CreditCardImportItem, Transaction } from "@/lib/api";
import { formatDebtSplitBadge } from "@/lib/debt-split";
import {
	cleanFinancedDescription,
	getFinancedOperation,
	hasFinancingSource,
	hasFinancingTarget,
} from "@/lib/financing-source-reference";
import { createCurrencyFormatter } from "@/lib/format-currency";

function toTransaction(
	item: CreditCardImportItem,
	creditCardId: string,
	creditCardName: string,
	currencyCode: string,
): Transaction {
	const financedOperation = getFinancedOperation(item.description);
	return {
		amount: Math.abs(item.installmentAmount < 0 ? item.installmentAmount : item.totalAmount),
		bookingCurrency: currencyCode,
		createdAt: item.createdAt,
		creditCardId,
		date: item.purchaseDate,
		debtSplit: item.isStatementCharge ? null : item.debtSplit,
		description:
			financedOperation?.merchant ??
			withoutImportedAnticipation(cleanFinancedDescription(item.description)),
		id: item.id,
		installmentAmount: item.installmentAmount,
		installments: item.installments,
		isRefund: item.installmentAmount < 0,
		refund: undefined,
		source: "CREDIT_CARD",
		sourceName: creditCardName,
		storeName: item.storeName,
		tags: item.tags,
		time: item.time,
		type: item.installmentAmount < 0 ? "REFUND" : "EXPENSE",
	};
}

function ImportAction({
	disabled,
	icon,
	onClick,
	text,
}: {
	disabled: boolean;
	icon: ReactNode;
	onClick: () => void;
	text: string;
}) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Button
					aria-label={text}
					className="cursor-pointer disabled:cursor-not-allowed"
					disabled={disabled}
					onClick={onClick}
					size="icon-sm"
					variant="outline"
				>
					{icon}
				</Button>
			</TooltipTrigger>
			<TooltipContent>{text}</TooltipContent>
		</Tooltip>
	);
}

export function CreditCardImportItemRow({
	currencyCode,
	creditCardId,
	creditCardName,
	disabled,
	importId,
	pending = false,
	item,
	onApprove,
	onDiscard,
	recurrence,
	onRecurrenceChange,
	onEdit,
	onReconcile,
	onReviewRefund,
}: {
	currencyCode: string;
	creditCardId: string;
	creditCardName: string;
	disabled: boolean;
	importId?: string;
	pending?: boolean;
	item: CreditCardImportItem;
	onApprove: () => void;
	onDiscard: () => void;
	recurrence?: PendingImportRecurrence;
	onRecurrenceChange: (recurrence: PendingImportRecurrence) => void;
	onEdit: () => void;
	onReconcile: () => void;
	onReviewRefund: () => void;
}) {
	const [associating, setAssociating] = useState(false);
	const base = toTransaction(item, creditCardId, creditCardName, currencyCode);
	const transaction = withRecurrencePreview(base, recurrence, item.editedFields);
	const financedOperation = getFinancedOperation(item.description);
	const cancellation = item.installmentAmount < 0 ? importedAnticipation(item.description) : null;
	const anticipated = item.installmentAmount > 0 ? importedAnticipation(item.description) : null;
	const requiresOriginal = Boolean(anticipated);
	const anticipatedAmount =
		anticipated?.reduce((sum, installment) => sum + installment.amountCents, 0) ?? 0;
	const currency = createCurrencyFormatter(currencyCode);

	return (
		<>
			<CreditPurchaseListItem
				actions={
					<>
						{importId &&
						item.installmentAmount > 0 &&
						!item.isStatementCharge &&
						!anticipated &&
						!financedOperation &&
						!hasFinancingSource(item.description) &&
						!hasFinancingTarget(item.description) &&
						!item.duplicates.length ? (
							<ImportAction
								disabled={disabled}
								icon={<LuLink />}
								onClick={() => setAssociating(true)}
								text={recurrence ? "Alterar recorrência" : "Associar a recorrência"}
							/>
						) : null}
						{item.duplicates.length ? (
							<ImportAction
								disabled={disabled}
								icon={<LuCircleAlert />}
								onClick={onReconcile}
								text={anticipated ? "Vincular compra original" : "Resolver duplicata"}
							/>
						) : null}
						{item.installmentAmount < 0 ? (
							<ImportAction
								disabled={disabled}
								icon={<LuPencil />}
								onClick={onReviewRefund}
								text="Revisar reembolso"
							/>
						) : (
							<ImportAction
								disabled={disabled}
								icon={pending ? <LuLoaderCircle className="animate-spin" /> : <LuPencil />}
								onClick={onEdit}
								text="Editar"
							/>
						)}
						<ImportAction
							disabled={disabled}
							icon={<LuTrash2 />}
							onClick={onDiscard}
							text="Descartar item"
						/>
						<ImportAction
							disabled={
								disabled ||
								(item.installmentAmount < 0
									? !item.refundReview
									: item.duplicates.length > 0 ||
										Boolean(requiresOriginal && !item.reconciledCreditPurchaseId))
							}
							icon={pending ? <LuLoaderCircle className="animate-spin" /> : <LuCheck />}
							onClick={onApprove}
							text={pending ? "Processando..." : "Aprovar"}
						/>
					</>
				}
				amount={
					anticipated && !cancellation ? (
						<strong>{currency.format(anticipatedAmount / 100)} nesta fatura</strong>
					) : (
						<strong className={item.installmentAmount < 0 ? "text-emerald-600" : undefined}>
							{currency.format(item.installmentAmount)}
						</strong>
					)
				}
				badges={
					<div className="flex flex-wrap items-center gap-1.5">
						{item.installmentAmount < 0 && <AppBadge variant="outline">Reembolso</AppBadge>}
						{item.isStatementCharge && <AppBadge variant="outline">Encargo da fatura</AppBadge>}
						{item.taxes?.map((tax, index) => (
							<AppBadge key={index} variant="outline">
								{tax.name}: {currency.format(tax.amount)}
							</AppBadge>
						))}
						{anticipated && (
							<AppBadge variant="outline">
								Antecipação de {anticipated.length} parcelas
							</AppBadge>
						)}
						{requiresOriginal && !item.reconciledCreditPurchaseId && (
							<AppBadge variant="outline">
								{item.duplicates.length
									? "Vincule à compra original"
									: "Importe a compra original"}
							</AppBadge>
						)}
						{financedOperation ? (
							<AppBadge
								className="h-auto min-h-7 py-1 leading-4 break-words whitespace-normal"
								variant="outline"
							>
								Crédito parcelado · IOF R$ {financedOperation.iof} incluído
							</AppBadge>
						) : null}
						{recurrence ? (
							<AppBadge variant="outline">Recorrência: {recurrence.name}</AppBadge>
						) : null}
						{hasFinancingSource(item.description) ? (
							<AppBadge variant="outline">Vinculada à compra original</AppBadge>
						) : null}
						{hasFinancingTarget(item.description) ? (
							<AppBadge variant="outline">Será compensada pelo crédito parcelado</AppBadge>
						) : null}
						{item.duplicates.length ? (
							<span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700">
								<LuCircleAlert />{" "}
								{anticipated ? "Escolha a compra original" : "Possível duplicata"}
							</span>
						) : item.reconciledCreditPurchaseId ? (
							<span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-700">
								<LuCheck /> Conciliada
							</span>
						) : null}
						<TransactionBadges
							accounts={[]}
							debtPersonName={formatDebtSplitBadge(transaction.debtSplit)}
							storeName={transaction.storeName}
							tags={transaction.tags}
						/>
					</div>
				}
				icon={
					item.installmentAmount < 0 ? (
						<div className="bg-muted flex size-11 shrink-0 items-center justify-center rounded-2xl text-emerald-600">
							<LuUndo2 aria-hidden="true" />
						</div>
					) : undefined
				}
				meta={
					<ImportItemDateTime
						currentInstallment={item.currentInstallment}
						date={
							requiresOriginal && !item.reconciledCreditPurchaseId
								? undefined
								: item.purchaseDate
						}
						installments={item.installments}
						originalPurchase={
							item.installmentAmount >= 0 &&
							(!requiresOriginal || Boolean(item.reconciledCreditPurchaseId))
						}
						time={item.time}
					/>
				}
				title={
					anticipated
						? `Antecipação - ${withoutImportedAnticipation(cleanFinancedDescription(item.description))}`
						: item.installmentAmount < 0
							? withoutImportedAnticipation(item.description)
									.replace(/^Reembolso\s*-\s*/iu, "")
									.trim() ||
								item.storeName ||
								"Reembolso"
							: transaction.description?.trim() || item.storeName || "Compra"
				}
			/>
			{associating && importId && (
				<AssociateImportedRecurrenceDialog
					date={item.purchaseDate}
					onOpenChange={setAssociating}
					onSelect={onRecurrenceChange}
					target={{ creditCardId, id: item.id, kind: "PURCHASE" }}
				/>
			)}
		</>
	);
}
