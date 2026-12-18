import { LuArrowLeftRight, LuTriangleAlert } from "react-icons/lu";
import type { FlowCarry } from "@/components/transactions/NewTransactionDialog/TransactionFlow";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import type { Dashboard } from "@/lib/api";
import { formatLocalDate } from "@/lib/date";
import { getFinancialAccountSummaryName } from "@/lib/financial-account";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { dashboardColors, dashboardEntrance } from "./dashboard-motion";

interface DashboardMonthShortfallProps {
	accounts: Dashboard["accounts"];
	currencyCode: string;
	onTransfer: (preset: FlowCarry) => void;
	shortfalls: NonNullable<Dashboard["accountShortfalls"]>;
}

/**
 * Previsão de saldo do mês: contas correntes que ficam negativas antes do fim do mês, considerando
 * faturas, recorrências e demais lançamentos previstos, com atalho para a transferência que cobre a falta.
 */
export function DashboardMonthShortfall({
	accounts,
	currencyCode,
	onTransfer,
	shortfalls,
}: DashboardMonthShortfallProps) {
	const currency = createCurrencyFormatter(currencyCode);
	const nameOf = (id: string) => {
		const account = accounts.find(item => item.id === id);
		return account
			? getFinancialAccountSummaryName({
					institution: account.institutionName ? { name: account.institutionName } : null,
					name: account.name,
					type: account.type,
				})
			: "Conta";
	};
	return (
		<Card
			aria-label="Previsão de saldo do mês"
			className="relative gap-3.5 p-[18px] leading-[normal] lg:p-6"
			role="region"
			style={{ animation: dashboardEntrance(0.3, 0.7) }}
			variant="glass"
		>
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex items-start gap-3">
					<span
						className="flex size-9 shrink-0 items-center justify-center rounded-xl"
						style={{
							background: "rgba(255,77,109,.16)",
							border: "1px solid rgba(255,77,109,.38)",
							color: "#ff4d6d",
						}}
					>
						<LuTriangleAlert aria-hidden="true" size={18} />
					</span>
					<div className="flex flex-col gap-[3px]">
						<h2 className="m-0 text-[15px] font-bold" style={{ color: dashboardColors.text }}>
							Saldo insuficiente para o mês
						</h2>
						<p className="m-0 text-[13px]" style={{ color: dashboardColors.muted }}>
							Faturas, recorrências e outros lançamentos previstos até o fim do mês superam o
							saldo.
						</p>
					</div>
				</div>
				<Chip tone="danger">
					{shortfalls.length === 1 ? "1 conta" : `${shortfalls.length} contas`}
				</Chip>
			</div>
			<div className="flex flex-col gap-2.5">
				{shortfalls.map(row => (
					<div
						className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-white/10 px-3.5 py-3"
						key={row.accountId}
					>
						<div className="min-w-0">
							<p
								className="m-0 truncate text-sm font-semibold"
								style={{ color: dashboardColors.text }}
							>
								{nameOf(row.accountId)}
							</p>
							<p className="m-0 text-xs" style={{ color: dashboardColors.muted }}>
								Faltam{" "}
								<strong className="tabular-nums" style={{ color: "#ff4d6d" }}>
									{currency.format(row.shortfall)}
								</strong>{" "}
								para cobrir o mês - o saldo fica negativo a partir de{" "}
								{formatLocalDate(row.date)}
							</p>
						</div>
						<Button
							onClick={() =>
								onTransfer({
									amount: row.shortfall.toFixed(2),
									currency: currencyCode,
									destinationFinancialAccountId: row.accountId,
									originFinancialAccountId: "",
								})
							}
							size="md"
							type="button"
							variant="outline"
						>
							<LuArrowLeftRight aria-hidden="true" size={14} />
							Transferir {currency.format(row.shortfall)}
						</Button>
					</div>
				))}
			</div>
		</Card>
	);
}
