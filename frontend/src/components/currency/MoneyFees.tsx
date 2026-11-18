import { formatAsset } from "@zaimu/finance/asset-amount";
import type { FinancialFee } from "@/lib/api";

export function MoneyFees({ fees, currency }: { fees?: FinancialFee[]; currency?: string }) {
	if (!fees?.length) return null;
	return (
		<p className="text-muted-foreground text-right text-xs">
			{fees
				.map(
					fee =>
						`${fee.name}: ${fee.type === "PERCENTAGE" ? `${new Intl.NumberFormat("pt-BR").format(Number(fee.amount))}%` : formatAsset(fee.amount, fee.assetCode ?? currency ?? "BRL")}`,
				)
				.join(" + ")}
		</p>
	);
}
