import { LuFastForward, LuPencil, LuPercent, LuRefreshCw, LuTrash2, LuUndo2 } from "react-icons/lu";
import { CreditPurchaseListItem } from "@/components/credit-purchases";
import { MoneyFees, OriginalMoneyDetails } from "@/components/currency";
import { SyncedIndicator } from "@/components/transactions/SyncedIndicator";
import { TransactionBadges } from "@/components/transactions/TransactionListItem/TransactionBadges";
import { Button } from "@/components/ui/Button";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import type { CreditPurchase } from "@/lib/api";
import { formatLocalDate, formatLocalTime } from "@/lib/date";
import { formatDebtSplitBadge } from "@/lib/debt-split";
import { createCurrencyFormatter } from "@/lib/format-currency";

export function CreditPurchaseRow({
	deleteDisabled,
	editDisabled,
	anticipateDisabled,
	associateFeeDisabled = false,
	refinanceDisabled,
	refundDisabled,
	onAnticipate,
	onAssociateFee,
	onDelete,
	onEdit,
	onRefinance,
	onRefund,
	purchase,
	readOnly = false,
}: {
	anticipateDisabled: boolean;
	associateFeeDisabled?: boolean;
	deleteDisabled: boolean;
	editDisabled: boolean;
	refinanceDisabled: boolean;
	refundDisabled: boolean;
	onAnticipate: () => void;
	/** Present only where the purchase can become a fee of another one. */
	onAssociateFee?: () => void;
	onDelete: () => void | Promise<void>;
	onEdit: () => void;
	onRefinance: () => void;
	onRefund: () => void;
	purchase: CreditPurchase;
	/** Card shared with view-only access: every mutating control stays disabled. */
	readOnly?: boolean;
}) {
	const readOnlyTip = (text: string) => (readOnly ? "Somente leitura" : text);
	const currencyCode = purchase.bookingCurrency ?? "BRL";
	const currency = createCurrencyFormatter(currencyCode);
	const tags = purchase.tags;
	const debtPersonName = formatDebtSplitBadge(purchase.debtSplit);
	const hasRefinancing = Boolean(purchase.refinancingPurchaseIds?.length);
	const description =
		purchase.feeDescription === "IOF do parcelamento"
			? (purchase.description ?? "").replace(/^FIN /u, "")
			: (purchase.description ?? "");
	const isRefinancing =
		Boolean(purchase.refinancedFromPurchaseId) || /^Parcelamento\s*-/u.test(description);
	const purchaseName =
		(isRefinancing ? description.replace(/^Parcelamento\s*-\s*/u, "") : description).trim() ||
		purchase.storeName ||
		"Compra";

	return (
		<CreditPurchaseListItem
			actions={
				<>
					{!purchase.isRefund ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									aria-label={`Gerenciar reembolsos de ${purchase.description}`}
									className="cursor-pointer"
									disabled={refundDisabled}
									onClick={onRefund}
									size="icon-sm"
									variant="outline"
								>
									<LuUndo2 />
								</Button>
							</TooltipTrigger>
							<TooltipContent>{readOnlyTip("Gerenciar reembolsos")}</TooltipContent>
						</Tooltip>
					) : null}
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								aria-label={`Editar ${purchase.description}`}
								className="cursor-pointer"
								disabled={editDisabled}
								onClick={onEdit}
								size="icon-sm"
								variant="outline"
							>
								<LuPencil />
							</Button>
						</TooltipTrigger>
						<TooltipContent>{readOnlyTip("Editar")}</TooltipContent>
					</Tooltip>
					{!purchase.isRefund &&
					!purchase.isStatementCharge &&
					!purchase.refinancedFromPurchaseId &&
					!purchase.isSettled &&
					!purchase.isReimbursed &&
					!purchase.settledByPurchaseId &&
					purchase.installments > purchase.currentInstallment ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									aria-label={`Antecipar parcelas de ${purchase.description}`}
									className="cursor-pointer"
									disabled={anticipateDisabled}
									onClick={onAnticipate}
									size="icon-sm"
									variant="outline"
								>
									<LuFastForward />
								</Button>
							</TooltipTrigger>
							<TooltipContent>{readOnlyTip("Antecipar parcelas")}</TooltipContent>
						</Tooltip>
					) : null}
					{onAssociateFee &&
					!purchase.isRefund &&
					!purchase.isStatementCharge &&
					!purchase.refinancedFromPurchaseId &&
					!purchase.refinancingPurchaseIds?.length &&
					purchase.installments === 1 &&
					!purchase.isSettled &&
					!purchase.isReimbursed &&
					!purchase.settledByPurchaseId ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									aria-label={`Associar ${purchase.description} como taxa de outra compra`}
									className="cursor-pointer"
									disabled={associateFeeDisabled}
									onClick={onAssociateFee}
									size="icon-sm"
									variant="outline"
								>
									<LuPercent />
								</Button>
							</TooltipTrigger>
							<TooltipContent>{readOnlyTip("Associar como taxa")}</TooltipContent>
						</Tooltip>
					) : null}
					{!purchase.isRefund &&
					!purchase.isStatementCharge &&
					!purchase.refinancedFromPurchaseId &&
					!purchase.isSettled &&
					!purchase.isReimbursed &&
					!purchase.settledByPurchaseId ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									aria-label={`Reparcelar ${purchase.description}`}
									className="cursor-pointer"
									disabled={refinanceDisabled}
									onClick={onRefinance}
									size="icon-sm"
									variant="outline"
								>
									<LuRefreshCw />
								</Button>
							</TooltipTrigger>
							<TooltipContent>{readOnlyTip("Reparcelar")}</TooltipContent>
						</Tooltip>
					) : null}
					<Tooltip>
						<TooltipTrigger asChild>
							<span>
								<ConfirmActionButton
									aria-label={`Excluir ${purchase.description}`}
									className="cursor-pointer"
									confirmation={
										purchase.refinancedFromPurchaseId
											? "Excluir este reparcelamento e seus sucessores permanentemente e restaurar as parcelas e dívidas da compra anterior?"
											: hasRefinancing
												? "Excluir esta compra, todos os reparcelamentos, parcelas e reembolsos permanentemente?"
												: purchase.installments > 1
													? "Excluir esta compra e todas as suas parcelas permanentemente?"
													: "Excluir esta compra permanentemente?"
									}
									disabled={deleteDisabled}
									onConfirm={onDelete}
									size="icon-sm"
									variant="destructive"
								>
									<LuTrash2 />
								</ConfirmActionButton>
							</span>
						</TooltipTrigger>
						<TooltipContent>
							{readOnly
								? "Somente leitura"
								: purchase.refinancedFromPurchaseId
									? "Excluir reparcelamento"
									: hasRefinancing
										? "Excluir compra e todos os reparcelamentos"
										: purchase.installments > 1
											? "Excluir compra e todas as parcelas"
											: "Excluir"}
						</TooltipContent>
					</Tooltip>
				</>
			}
			amount={
				<>
					<strong
						className={
							purchase.isRefund
								? "text-emerald-600"
								: purchase.isSettled || purchase.isReimbursed
									? "text-muted-foreground line-through"
									: undefined
						}
					>
						{currency.format(purchase.installmentAmount)}
					</strong>
					<OriginalMoneyDetails
						bookingCurrency={currencyCode}
						currency={purchase.currency}
						originalAmount={purchase.originalAmount}
					/>
					<MoneyFees currency={currencyCode} fees={purchase.fees} />
				</>
			}
			badges={
				purchase.storeName || debtPersonName || tags?.length || purchase.recurrenceId ? (
					<TransactionBadges
						accounts={[]}
						debtPersonName={debtPersonName}
						isRecurring={Boolean(purchase.recurrenceId)}
						storeName={purchase.storeName}
						tags={tags}
					/>
				) : null
			}
			details={
				purchase.feeAmount && purchase.feeDescription ? (
					<p className="text-muted-foreground mt-1 text-xs">
						Inclui {purchase.feeDescription}: {currency.format(purchase.feeAmount)}
					</p>
				) : null
			}
			meta={
				<>
					{formatLocalDate(purchase.purchaseDate)}
					{purchase.currentInstallment === 1 && formatLocalTime(purchase.time)
						? ` · ${formatLocalTime(purchase.time)}`
						: ""}
					{purchase.isRefund ? " · Reembolso" : ""}
					{purchase.isReimbursed ? " · Reembolsada" : ""}
					{purchase.isForecast ? " · Previsão" : ""}
					{purchase.isStatementCharge ? " · Juros e encargos" : ""}
					{purchase.installments > 1
						? ` · ${purchase.currentInstallment}/${purchase.installments}`
						: ""}
					{!purchase.refinancedFromPurchaseId && purchase.refinancingPurchaseIds?.length
						? " · Reparcelada"
						: ""}
				</>
			}
			title={
				<span className="inline-flex max-w-full items-center gap-1.5 align-bottom">
					<span className="truncate">
						{isRefinancing ? `Parcelamento - ${purchaseName}` : purchaseName}
					</span>
					{purchase.isSynced ? <SyncedIndicator /> : null}
				</span>
			}
		/>
	);
}
