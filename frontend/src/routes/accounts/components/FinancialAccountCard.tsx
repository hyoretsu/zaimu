import { useState } from "react";
import {
	LuBanknote,
	LuBitcoin,
	LuCreditCard,
	LuEllipsis,
	LuEye,
	LuEyeOff,
	LuFileUp,
	LuLandmark,
	LuPiggyBank,
	LuReceiptText,
	LuScale,
	LuSend,
	LuSparkles,
	LuTrash2,
	LuWallet,
} from "react-icons/lu";
import { AccountTransferDialog } from "@/components/account-transfers";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { InstitutionLogo } from "@/components/institution-logo";
import { OwnerBadge, useOwnerAccent } from "@/components/sharing";
import {
	ImportTransactionsDialog,
	supportsTransactionImport,
	TransactionImportReviewDialog,
} from "@/components/transaction-imports";
import { AppBadge } from "@/components/ui/AppBadge";
import { Button } from "@/components/ui/Button";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import { primaryCurrency } from "@/lib/account-assets";
import type { FinancialAccount, FinancialInstitution } from "@/lib/api";
import {
	getFinancialAccountCurrencyValue,
	getFinancialAccountDisplayName,
	getFinancialAccountTitle,
	getFinancialAccountTypeLabel,
} from "@/lib/financial-account";
import { AccountAssetBreakdown } from "./AccountAssetBreakdown";
import { BalanceAdjustmentsDialog } from "./BalanceAdjustmentsDialog";
import { CreateFinancialAccountDialog } from "./CreateFinancialAccountDialog";
import { CreditCardAccountSummary } from "./CreditCardAccountSummary";
import { FinancialAccountStatementDialog } from "./FinancialAccountStatementDialog";
import { RecalculateAccountYieldButton } from "./RecalculateAccountYieldButton";

const accountType = {
	CASH: { icon: LuBanknote },
	CHECKING: { icon: LuLandmark },
	CREDIT_CARD: { icon: LuCreditCard },
	CRYPTO: { icon: LuBitcoin },
	INVESTMENT: { icon: LuWallet },
	REWARDS: { icon: LuSparkles },
	SAVINGS: { icon: LuPiggyBank },
} as const;

const points = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });

export function FinancialAccountCard({
	account,
	compact = false,
	hideOwnerStripe = false,
	institutionName,
	institutions,
	onDelete,
	onHide,
	onUpdate,
	rewardAccounts,
}: {
	account: FinancialAccount;
	compact?: boolean;
	hideOwnerStripe?: boolean;
	institutionName?: string;
	institutions: FinancialInstitution[];
	onDelete: () => void | Promise<void>;
	onHide: () => void;
	onUpdate: Parameters<typeof CreateFinancialAccountDialog>[0]["onUpdate"];
	rewardAccounts: FinancialAccount[];
}) {
	const accentOf = useOwnerAccent();
	const [statementAccountId, setStatementAccountId] = useUrlModalSelection("statementAccountId", [
		`account.${account.id}.transactions.groups`,
	]);
	const statementOpen = statementAccountId === account.id && account.type !== "CREDIT_CARD";
	const setStatementOpen = (open: boolean) => setStatementAccountId(open ? account.id : null);
	const [menuOpen, setMenuOpen] = useState(false);
	const [transferOpen, setTransferOpen] = useState(false);
	const [adjustingBalance, setAdjustingBalance] = useState(false);
	const [importOpen, setImportOpen] = useState(false);
	const [reviewingImportId, setReviewingImportId] = useState<string | null>(null);
	const readOnly = account.access === "VIEW";
	const shared = account.access !== undefined && account.access !== "OWNER" && Boolean(account.ownerId);
	const config = accountType[account.type];
	const Icon = config.icon;
	const displayName = getFinancialAccountDisplayName(account);
	const typeLabel = getFinancialAccountTypeLabel(account.type);
	const listName = getFinancialAccountTitle(account);
	const canAdjustBalance =
		!readOnly &&
		account.type !== "CREDIT_CARD" &&
		(account.type !== "REWARDS" || account.rewardsAccount?.kind === "CASHBACK");
	const canImport =
		!readOnly &&
		account.type !== "CREDIT_CARD" &&
		account.type !== "CRYPTO" &&
		account.type !== "REWARDS";
	const importSupported = supportsTransactionImport(account);
	const accountHasCustomTitle = Boolean(account.name?.trim() && listName !== typeLabel);
	const institutionLogoUrl =
		account.institution?.logoUrl ??
		institutions.find(institution => institution.id === account.institutionId)?.logoUrl;
	return (
		<article
			className={`group bg-card shadow-card ${shared && !hideOwnerStripe ? "hover:border-y-primary/30 hover:border-r-primary/30" : "hover:border-primary/30"} rounded-2xl border ${compact ? "p-3 sm:p-5" : "p-5"} min-w-0 transition hover:-translate-y-0.5 ${shared && !hideOwnerStripe ? `border-l-4 ${accentOf(account.ownerId!).stripe}` : ""} ${compact ? "row-span-3 grid grid-rows-subgrid gap-y-0 sm:row-auto sm:flex sm:grid-rows-none sm:flex-col" : "row-span-3 grid grid-rows-subgrid gap-y-0"}`}
		>
			<div className="flex min-h-16 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
				<div className="flex min-w-0 flex-1 items-start gap-3">
					<span
						className={`bg-primary/10 text-primary size-11 shrink-0 items-center justify-center rounded-2xl ${compact ? "hidden sm:flex" : "flex"}`}
					>
						<Icon className="size-5" />
					</span>
					<div className="min-w-0">
						<h2 className="text-base leading-snug font-bold break-words">{listName}</h2>
						{institutionName && (
							<p className="text-muted-foreground mt-0.5 flex items-center gap-1.5 text-sm">
								<InstitutionLogo
									className="size-3.5 shrink-0"
									fallback={LuLandmark}
									logoUrl={institutionLogoUrl}
								/>
								<span className="truncate">{institutionName}</span>
							</p>
						)}
						{(accountHasCustomTitle || shared) && (
							<div className="mt-1 flex flex-wrap items-center gap-1.5">
								{accountHasCustomTitle && (
									<AppBadge variant="secondary">{typeLabel}</AppBadge>
								)}
								{shared && (
									<OwnerBadge
										access={account.access ?? "OWNER"}
										ownerId={account.ownerId ?? ""}
									/>
								)}
							</div>
						)}
					</div>
				</div>
				<div
					className={`flex shrink-0 items-center gap-2 sm:self-start ${compact ? "mt-auto self-start" : "self-end"}`}
				>
					{readOnly ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<span
									aria-label="Somente leitura"
									className="text-muted-foreground inline-flex size-8 items-center justify-center"
									role="img"
								>
									<LuEye aria-hidden className="size-4" />
								</span>
							</TooltipTrigger>
							<TooltipContent>Somente leitura</TooltipContent>
						</Tooltip>
					) : (
						<CreateFinancialAccountDialog
							account={account}
							contextual
							iconOnly
							institutions={institutions}
							onCreate={async () => undefined}
							onUpdate={onUpdate}
							pending={false}
							rewardAccounts={rewardAccounts}
						/>
					)}
					{!readOnly && (
						<Popover onOpenChange={setMenuOpen} open={menuOpen}>
							<PopoverTrigger asChild>
								<Button
									aria-label={`Mais ações de ${displayName}`}
									className="cursor-pointer"
									size="icon-sm"
									variant="outline"
								>
									<LuEllipsis />
								</Button>
							</PopoverTrigger>
							<PopoverContent align="end" className="flex w-56 flex-col gap-2 p-2">
								<Button
									className="w-full cursor-pointer justify-start"
									onClick={() => {
										setMenuOpen(false);
										setTransferOpen(true);
									}}
									size="sm"
									variant="outline"
								>
									<LuSend /> Transferir conta
								</Button>
								{canAdjustBalance && (
									<Button
										className="w-full cursor-pointer justify-start"
										onClick={() => {
											setMenuOpen(false);
											setAdjustingBalance(true);
										}}
										size="sm"
										variant="outline"
									>
										<LuScale /> Ajustes de saldo
									</Button>
								)}
								{canImport && (
									<Button
										className="w-full cursor-pointer justify-start disabled:cursor-not-allowed"
										disabled={!importSupported}
										onClick={() => {
											setMenuOpen(false);
											setImportOpen(true);
										}}
										size="sm"
										variant="outline"
									>
										<LuFileUp /> Importar extrato
									</Button>
								)}
								{account.type !== "CREDIT_CARD" && account.type !== "CRYPTO" && (
									<RecalculateAccountYieldButton account={account} />
								)}
								<Button
									className="w-full cursor-pointer justify-start"
									onClick={onHide}
									size="sm"
									variant="outline"
								>
									{account.isHidden ? <LuEye /> : <LuEyeOff />}
									{account.isHidden ? "Mostrar conta" : "Esconder conta"}
								</Button>
								<ConfirmActionButton
									className="w-full cursor-pointer justify-start"
									confirmation={`Excluir ${displayName} permanentemente?`}
									onConfirm={onDelete}
									size="sm"
									variant="destructive"
								>
									<LuTrash2 /> Excluir conta
								</ConfirmActionButton>
							</PopoverContent>
						</Popover>
					)}
				</div>
			</div>
			<div className="border-border/70 mt-6 border-t pt-4">
				{account.type === "CREDIT_CARD" ? (
					<CreditCardAccountSummary accountId={account.id} />
				) : account.type === "REWARDS" && account.rewardsAccount?.kind === "POINTS" ? (
					<>
						<p className="text-muted-foreground text-xs">Pontos acumulados</p>
						<p className="mt-1 text-2xl font-bold">
							{points.format(account.pointsBalance ?? 0)} pontos
						</p>
						{account.rewardsAccount.conversionPoints ? (
							<p className="text-muted-foreground mt-1 text-sm">
								Equivalente a{" "}
								<PreferredMoneyAmount
									values={[
										{
											amount: getFinancialAccountCurrencyValue(account),
											currency:
												account.rewardsAccount.conversionCurrency ??
												primaryCurrency(account) ??
												"BRL",
										},
									]}
								/>
							</p>
						) : null}
					</>
				) : (
					<>
						<p className="text-muted-foreground text-xs">
							{account.type === "REWARDS" ? "Cashback disponível" : "Saldo disponível"}
						</p>
						<p
							className={`mt-1 font-bold ${compact ? "text-lg break-words sm:text-2xl" : "text-2xl"}`}
						>
							<PreferredMoneyAmount
								currency={primaryCurrency(account) ?? undefined}
								highlightNegative
								values={account.assets.map(asset => ({
									amount: asset.balance,
									currency: asset.assetCode,
								}))}
							/>
						</p>
						<AccountAssetBreakdown assets={account.assets} currency={primaryCurrency(account)} />
						{account.netBalance != null && (
							<p className="text-muted-foreground mt-1 text-sm">
								Saldo líquido:{" "}
								<PreferredMoneyAmount
									currency={primaryCurrency(account) ?? undefined}
									values={[
										{
											amount: account.netBalance,
											currency: primaryCurrency(account) ?? "BRL",
										},
									]}
								/>
							</p>
						)}
					</>
				)}
			</div>
			<div>
				{account.type !== "CREDIT_CARD" &&
				(account.type !== "REWARDS" || account.rewardsAccount?.kind === "CASHBACK") ? (
					<Button
						className="mt-4 w-full cursor-pointer"
						onClick={() => setStatementOpen(true)}
						size="sm"
						variant="outline"
					>
						<LuReceiptText /> Extrato
					</Button>
				) : null}
				{canImport ? (
					<>
						<ImportTransactionsDialog
							defaultFinancialAccountId={account.id}
							onImported={setReviewingImportId}
							onOpenChange={setImportOpen}
							open={importOpen}
						/>
						<TransactionImportReviewDialog
							importId={reviewingImportId}
							onOpenChange={nextOpen => !nextOpen && setReviewingImportId(null)}
							open={reviewingImportId !== null}
						/>
					</>
				) : null}
				{!readOnly && (
					<AccountTransferDialog
						accountId={account.id}
						hideTrigger
						onOpenChange={setTransferOpen}
						open={transferOpen}
					/>
				)}
				{canAdjustBalance && (
					<BalanceAdjustmentsDialog
						account={account}
						onOpenChange={setAdjustingBalance}
						open={adjustingBalance}
					/>
				)}
				{account.type !== "CREDIT_CARD" && (
					<FinancialAccountStatementDialog
						account={account}
						institutions={institutions}
						onDelete={onDelete}
						onHide={onHide}
						onOpenChange={setStatementOpen}
						onUpdate={onUpdate}
						open={statementOpen}
						rewardAccounts={rewardAccounts}
					/>
				)}
			</div>
		</article>
	);
}
