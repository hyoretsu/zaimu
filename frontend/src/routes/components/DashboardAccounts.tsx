import { Link } from "@tanstack/react-router";
import { isCryptoAsset } from "@zaimu/finance/money";
import { LuArrowRight, LuLandmark, LuWallet } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { InstitutionLogo } from "@/components/institution-logo";
import { isForeign, OwnerBadge, useOwnerStripe } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import type { Dashboard } from "@/lib/api";
import { formatLocalDate } from "@/lib/date";
import { getFinancialAccountSummaryName } from "@/lib/financial-account";
import { DashboardEmptyList } from "./DashboardEmptyList";
import {
	dashboardListButtonClass,
	DashboardListCard,
	dashboardListRowClass,
	DashboardListSkeleton,
	dashboardMoneyStyle,
} from "./DashboardListCard";

const accountTypeLabel = (type: Dashboard["accounts"][number]["type"]) =>
	type === "SAVINGS"
		? "Renda fixa"
		: type === "INVESTMENT"
			? "Renda variável"
			: type === "CASH"
				? "Dinheiro"
				: type === "CRYPTO"
					? "Cripto"
					: type === "REWARDS"
						? "Recompensas"
						: "Conta corrente";

const mobilePreviewLimit = 4;
const desktopPreviewLimit = 6;

// A single account balance is not a multi-currency total, so it stays in the account's own
// currency; crypto assets cannot be a consolidation target and fall back to the preferred one.
const getDisplayCurrency = (account: Dashboard["accounts"][number]) =>
	account.currency && !isCryptoAsset(account.currency) ? account.currency : undefined;

interface DashboardAccountsProps {
	accounts?: Dashboard["accounts"];
	endDate: string;
	loading?: boolean;
}

export function DashboardAccounts({ accounts = [], endDate, loading = false }: DashboardAccountsProps) {
	const ownerStripe = useOwnerStripe();
	const [panel, setPanel] = useUrlModalSelection("panel");
	const open = panel === "accounts";
	const setOpen = (open: boolean) => setPanel(open ? "accounts" : null);
	const getName = (account: Dashboard["accounts"][number]) =>
		getFinancialAccountSummaryName({
			institution: account.institutionName ? { name: account.institutionName } : null,
			name: account.name,
			type: account.type,
		});
	const ordered = accounts
		.filter(account => account.balance !== 0)
		.toSorted((left, right) => {
			if (left.balance === null) return right.balance === null ? 0 : -1;
			if (right.balance === null) return 1;
			return right.balance - left.balance;
		});
	return (
		<>
			<DashboardListCard
				action={
					<button className={dashboardListButtonClass} onClick={() => setOpen(true)} type="button">
						Ver todas <LuArrowRight aria-hidden="true" size={14} />
					</button>
				}
				description={`Saldos em ${formatLocalDate(endDate)}`}
				icon={LuLandmark}
				title="Contas"
			>
				<div className="flex flex-col gap-1.5">
					{loading &&
						[1, 2, 3, 4].map(item => (
							<div className={dashboardListRowClass} key={item}>
								<DashboardListSkeleton
									height={38}
									radius={12}
									style={{ flexShrink: 0 }}
									width={38}
								/>
								<div className="min-w-0 flex-1">
									<p className="m-0">
										<DashboardListSkeleton width={110} />
									</p>
									<p className="mt-0.5 mb-0">
										<DashboardListSkeleton height="0.7em" width={70} />
									</p>
								</div>
								<DashboardListSkeleton width={84} />
							</div>
						))}
					{!loading &&
						ordered.map((account, index) => (
							<div
								className={`${dashboardListRowClass} ${
									index >= desktopPreviewLimit
										? "hidden"
										: index >= mobilePreviewLimit
											? "hidden lg:flex"
											: ""
								} ${ownerStripe(account)}`}
								key={account.id}
							>
								<span
									aria-hidden="true"
									className="flex size-[38px] shrink-0 items-center justify-center rounded-xl border border-[rgba(255,255,255,.1)] text-sm font-bold text-white"
									style={{
										background:
											account.type === "SAVINGS"
												? "rgba(255,210,63,.22)"
												: account.type === "INVESTMENT"
													? "rgba(167,139,250,.24)"
													: "rgba(56,189,248,.22)",
									}}
								>
									{account.institutionLogoUrl ? (
										<InstitutionLogo
											className="size-5 shrink-0"
											fallback={account.institutionName ? LuLandmark : LuWallet}
											logoUrl={account.institutionLogoUrl}
										/>
									) : (
										getName(account).trim().charAt(0).toUpperCase()
									)}
								</span>
								<div className="min-w-0 flex-1">
									<p className="m-0 flex min-w-0 items-center gap-2 text-sm font-semibold text-[#f4f4f8]">
										<span className="truncate">{getName(account)}</span>
										{isForeign(account) && (
											<OwnerBadge access={account.access} ownerId={account.ownerId} />
										)}
									</p>
									<p className="mt-0.5 mb-0 text-xs text-[#8b8b9e]">
										{accountTypeLabel(account.type)}
									</p>
								</div>
								<strong
									className="text-sm font-bold text-[#f4f4f8] tabular-nums"
									style={dashboardMoneyStyle}
								>
									<PreferredMoneyAmount
										currency={getDisplayCurrency(account)}
										error={account.balance === null}
										values={[
											{
												amount: account.balance ?? 0,
												currency: account.currency ?? "BRL",
											},
										]}
									/>
								</strong>
							</div>
						))}
					{!loading && !ordered.length && (
						<DashboardEmptyList
							action={
								accounts.length ? undefined : { label: "Adicionar conta", to: "/accounts" }
							}
							description={
								accounts.length
									? "Nenhuma conta tem saldo na data selecionada."
									: "Adicione sua primeira conta para ver saldos e acompanhar seu patrimônio."
							}
							icon={LuLandmark}
							title={accounts.length ? "Nenhuma conta com saldo" : "Nenhuma conta ainda"}
						/>
					)}
				</div>
			</DashboardListCard>
			<Dialog onOpenChange={setOpen} open={open} url={{ parameter: "panel", value: "accounts" }}>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>Todas as contas</DialogTitle>
						<DialogDescription>
							Contas monetárias e investimentos incluídos no saldo em {formatLocalDate(endDate)}
							.
						</DialogDescription>
					</DialogHeader>
					<DialogBody>
						<div>
							<div className="space-y-3 pr-3">
								{!ordered.length && (
									<p className="text-muted-foreground text-sm">Nenhuma conta com saldo.</p>
								)}
								{ordered.map(account => (
									<div
										className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${ownerStripe(account)}`}
										key={account.id}
									>
										<div className="min-w-0">
											<p className="flex flex-wrap items-center gap-2 font-medium">
												{getName(account)}
												{isForeign(account) && (
													<OwnerBadge
														access={account.access}
														ownerId={account.ownerId}
													/>
												)}
											</p>
											<p className="text-muted-foreground text-xs">
												{account.type === "SAVINGS"
													? "Renda fixa"
													: account.type === "INVESTMENT"
														? "Renda variável"
														: account.type === "CASH"
															? "Dinheiro"
															: account.type === "CRYPTO"
																? "Cripto"
																: account.type === "REWARDS"
																	? "Recompensas"
																	: "Conta corrente"}
											</p>
										</div>
										<div className="flex shrink-0 flex-col items-end gap-2 text-right">
											<strong className="tabular-nums">
												<PreferredMoneyAmount
													currency={getDisplayCurrency(account)}
													error={account.balance === null}
													values={[
														{
															amount: account.balance ?? 0,
															currency: account.currency ?? "BRL",
														},
													]}
												/>
											</strong>
											<Button
												asChild
												className="cursor-pointer"
												size="sm"
												variant="outline"
											>
												<Link
													search={{ statementAccountId: account.id }}
													to="/accounts"
												>
													Extrato <LuArrowRight />
												</Link>
											</Button>
										</div>
									</div>
								))}
							</div>
						</div>
					</DialogBody>
					<DialogFooter>
						<Button asChild className="cursor-pointer" variant="outline">
							<Link to="/accounts">
								Gerenciar contas <LuArrowRight />
							</Link>
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
