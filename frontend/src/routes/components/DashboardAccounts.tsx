import { Link } from "@tanstack/react-router";
import { isCryptoAsset } from "@zaimu/finance/money";
import { LuArrowRight, LuLandmark, LuWallet } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { InstitutionLogo } from "@/components/institution-logo";
import { isForeign, OwnerBadge, useOwnerStripe } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import type { Dashboard } from "@/lib/api";
import { formatLocalDate } from "@/lib/date";
import { getFinancialAccountSummaryName } from "@/lib/financial-account";

const mobilePreviewLimit = 4;
const desktopPreviewLimit = 9;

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
	const logo = (account: Dashboard["accounts"][number]) => (
		<InstitutionLogo
			className="text-muted-foreground size-5 shrink-0"
			fallback={account.institutionName ? LuLandmark : LuWallet}
			logoUrl={account.institutionLogoUrl}
		/>
	);
	const ordered = accounts
		.filter(account => account.balance !== 0)
		.toSorted((left, right) => {
			if (left.balance === null) return right.balance === null ? 0 : -1;
			if (right.balance === null) return 1;
			return right.balance - left.balance;
		});
	return (
		<>
			<Card>
				<CardHeader className="flex-row items-center justify-between">
					<div>
						<CardTitle className="flex items-center gap-2">
							<LuLandmark className="text-primary" /> Contas
						</CardTitle>
						<p className="text-muted-foreground mt-1 text-xs">
							Saldos em {formatLocalDate(endDate)}
						</p>
					</div>
					<Button
						className="cursor-pointer"
						onClick={() => setOpen(true)}
						size="sm"
						variant="outline"
					>
						Ver todas <LuArrowRight />
					</Button>
				</CardHeader>
				<CardContent className="space-y-3">
					{loading &&
						[1, 2, 3].map(item => (
							<div
								className="flex items-center justify-between rounded-xl border p-3"
								key={item}
							>
								<Skeleton className="h-5 w-40 max-w-[60%]" />
								<Skeleton className="h-5 w-24" />
							</div>
						))}
					{ordered.map((account, index) => (
						<div
							className={`${
								index >= desktopPreviewLimit
									? "hidden"
									: index >= mobilePreviewLimit
										? "hidden items-center justify-between rounded-xl border p-3 lg:flex"
										: "flex items-center justify-between rounded-xl border p-3"
							} ${ownerStripe(account)}`}
							key={account.id}
						>
							<span className="flex min-w-0 flex-wrap items-center gap-2">
								{logo(account)}
								{getName(account)}
								{isForeign(account) && (
									<OwnerBadge access={account.access} ownerId={account.ownerId} />
								)}
							</span>
							<strong>
								<PreferredMoneyAmount
									currency={getDisplayCurrency(account)}
									error={account.balance === null}
									values={[
										{ amount: account.balance ?? 0, currency: account.currency ?? "BRL" },
									]}
								/>
							</strong>
						</div>
					))}
					{!loading && !ordered.length && (
						<p className="text-muted-foreground text-sm">Nenhuma conta com saldo.</p>
					)}
				</CardContent>
			</Card>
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
												{logo(account)}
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
