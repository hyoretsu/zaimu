import { useState } from "react";
import {
	LuEllipsis,
	LuEye,
	LuEyeOff,
	LuFileUp,
	LuLandmark,
	LuReceiptText,
	LuScale,
	LuSend,
	LuTrash2,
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
import { Button, buttonVariants } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { AuroraTile } from "@/components/ui/GlassDialog";
import { MenuItem, menuItemClassName, MenuPanel } from "@/components/ui/MenuPanel";
import { Popover, PopoverTrigger } from "@/components/ui/Popover";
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
import { cn } from "@/lib/utils";
import { accountTypeIcons } from "./account-type-icons";
import { AccountAssetBreakdown } from "./AccountAssetBreakdown";
import { BalanceAdjustmentsDialog } from "./BalanceAdjustmentsDialog";
import { CreateFinancialAccountDialog } from "./CreateFinancialAccountDialog";
import { CreditCardAccountSummary } from "./CreditCardAccountSummary";
import { FinancialAccountStatementDialog } from "./FinancialAccountStatementDialog";
import { RecalculateAccountYieldButton } from "./RecalculateAccountYieldButton";

const points = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });

export function FinancialAccountCard({
	account,
	hideOwnerStripe = false,
	institutionName,
	institutions,
	onDelete,
	onHide,
	onUpdate,
	rewardAccounts,
}: {
	account: FinancialAccount;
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
	const Icon = accountTypeIcons[account.type];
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
		<Card
			className={cn(
				"group relative row-span-3 grid min-w-0 grid-rows-subgrid gap-y-0 overflow-visible rounded-[20px] p-[18px] transition hover:border-white/16",
				shared && !hideOwnerStripe && `border-l-[3px] ${accentOf(account.ownerId!).stripe}`,
			)}
			role="article"
			variant="glass"
		>
			<div className="flex min-w-0 items-start gap-3">
				<AuroraTile size={40}>
					<Icon className="size-[18px]" />
				</AuroraTile>
				<div className="flex min-w-0 flex-1 flex-col gap-1.5">
					<h3 className="m-0 text-[15px] leading-[1.3] font-bold [overflow-wrap:anywhere] text-[#f4f4f8]">
						{listName}
					</h3>
					{institutionName && (
						<p className="-mt-0.5 mb-0 flex min-w-0 items-center gap-1.5 text-[12.5px] text-[#8b8b9e]">
							<InstitutionLogo
								className="size-3 shrink-0"
								fallback={LuLandmark}
								logoUrl={institutionLogoUrl}
							/>
							<span className="truncate">{institutionName}</span>
						</p>
					)}
					{(accountHasCustomTitle || shared) && (
						<div className="flex flex-wrap items-center gap-[5px]">
							{accountHasCustomTitle && <Chip>{typeLabel}</Chip>}
							{shared && (
								<OwnerBadge
									access={account.access ?? "OWNER"}
									className="h-6 rounded-full text-[11.5px]"
									ownerId={account.ownerId ?? ""}
								/>
							)}
						</div>
					)}
				</div>
				<div className="relative flex shrink-0 gap-1.5">
					{readOnly ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<span
									aria-label="Somente leitura"
									className="inline-flex size-8 items-center justify-center text-[#a3a3b4]"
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
							triggerClassName={buttonVariants({
								className: "size-8 rounded-[10px] [&_svg]:size-3.5",
								size: "icon-sm",
								variant: "outline",
							})}
						/>
					)}
					{!readOnly && (
						<Popover onOpenChange={setMenuOpen} open={menuOpen}>
							<PopoverTrigger asChild>
								<Button
									aria-label={`Mais ações de ${displayName}`}
									className="rounded-[10px]"
									size="icon-sm"
									variant="outline"
								>
									<LuEllipsis />
								</Button>
							</PopoverTrigger>
							<MenuPanel align="end" className="w-56" sideOffset={6}>
								<MenuItem
									onClick={() => {
										setMenuOpen(false);
										setTransferOpen(true);
									}}
								>
									<LuSend /> Transferir conta
								</MenuItem>
								{canAdjustBalance && (
									<MenuItem
										onClick={() => {
											setMenuOpen(false);
											setAdjustingBalance(true);
										}}
									>
										<LuScale /> Ajustes de saldo
									</MenuItem>
								)}
								{canImport && (
									<MenuItem
										disabled={!importSupported}
										onClick={() => {
											setMenuOpen(false);
											setImportOpen(true);
										}}
									>
										<LuFileUp /> Importar extrato
									</MenuItem>
								)}
								{account.type !== "CREDIT_CARD" && account.type !== "CRYPTO" && (
									<RecalculateAccountYieldButton account={account} />
								)}
								<MenuItem onClick={onHide}>
									{account.isHidden ? <LuEye /> : <LuEyeOff />}
									{account.isHidden ? "Mostrar conta" : "Esconder conta"}
								</MenuItem>
								<ConfirmActionButton
									className={menuItemClassName(true)}
									confirmation={`Excluir ${displayName} permanentemente?`}
									onConfirm={onDelete}
									variant="ghost"
								>
									<LuTrash2 /> Excluir conta
								</ConfirmActionButton>
							</MenuPanel>
						</Popover>
					)}
				</div>
			</div>
			<div className="mt-3.5 flex flex-col gap-1 border-t border-white/7 pt-3">
				{account.type === "CREDIT_CARD" ? (
					<CreditCardAccountSummary accountId={account.id} />
				) : account.type === "REWARDS" && account.rewardsAccount?.kind === "POINTS" ? (
					<>
						<p className="m-0 text-xs text-[#8b8b9e]">Pontos acumulados</p>
						<p className="m-0 text-[23px] font-extrabold tracking-[-0.02em] [overflow-wrap:anywhere] tabular-nums">
							{points.format(account.pointsBalance ?? 0)} pontos
						</p>
						{account.rewardsAccount.conversionPoints ? (
							<p className="m-0 text-[13px] text-[#a3a3b4]">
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
						<p className="m-0 text-xs text-[#8b8b9e]">
							{account.type === "REWARDS" ? "Cashback disponível" : "Saldo disponível"}
						</p>
						<p className="m-0 text-[23px] font-extrabold tracking-[-0.02em] [overflow-wrap:anywhere] tabular-nums">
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
							<p className="m-0 mt-0.5 text-[13px] text-[#a3a3b4]">
								Saldo líquido:{" "}
								<span className="font-semibold text-[#e4e4ee]">
									<PreferredMoneyAmount
										currency={primaryCurrency(account) ?? undefined}
										values={[
											{
												amount: account.netBalance,
												currency: primaryCurrency(account) ?? "BRL",
											},
										]}
									/>
								</span>
							</p>
						)}
					</>
				)}
			</div>
			<div>
				{account.type !== "CREDIT_CARD" &&
				(account.type !== "REWARDS" || account.rewardsAccount?.kind === "CASHBACK") ? (
					<Button
						className="mt-3.5 h-[38px] w-full text-[13.5px]"
						onClick={() => setStatementOpen(true)}
						size="xl"
						variant="outline"
					>
						<LuReceiptText aria-hidden="true" /> Extrato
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
		</Card>
	);
}
