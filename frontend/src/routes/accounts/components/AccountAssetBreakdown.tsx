import { useState } from "react";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { useNetworks } from "@/components/network-suggestions";
import { Button } from "@/components/ui/Button";
import { assetKey, networkName } from "@/lib/account-assets";
import type { FinancialAccount } from "@/lib/api";
import { formatAssetAmount } from "@/lib/format-currency";
import { useCurrencyStore } from "@/stores/currency";

const COLLAPSED_ASSET_COUNT = 3;

export function AccountAssetBreakdown({
	assets,
	currency,
}: {
	assets: FinancialAccount["assets"];
	/** The account's default currency; falls back to the user's preferred one. */
	currency?: string | null;
}) {
	const preferredCurrency = useCurrencyStore(state => state.currency);
	const displayCurrency = currency ?? preferredCurrency;
	const [expanded, setExpanded] = useState(false);
	const networks = useNetworks().data;

	if (assets.length === 0) return null;
	if (assets.length === 1 && assets[0]?.assetCode === displayCurrency && !assets[0].networkId) return null;

	const collapsible = assets.length > COLLAPSED_ASSET_COUNT;
	const visible = collapsible && !expanded ? assets.slice(0, COLLAPSED_ASSET_COUNT) : assets;

	return (
		<>
			<ul className="mt-2 grid gap-1">
				{visible.map(asset => (
					<li
						className="flex items-baseline justify-between gap-3 text-sm"
						key={assetKey(asset.assetCode, asset.networkId)}
					>
						<span
							className={`min-w-0 break-words ${asset.balance.startsWith("-") ? "text-destructive" : "text-muted-foreground"}`}
						>
							{formatAssetAmount(asset.balance, asset.assetCode)}
							{asset.networkId && (
								<span className="text-muted-foreground">
									{" "}
									· {networkName(networks, asset.networkId) ?? "Rede"}
								</span>
							)}
						</span>
						{asset.assetCode !== displayCurrency && (
							<span className="text-muted-foreground shrink-0 text-xs">
								≈{" "}
								<PreferredMoneyAmount
									currency={displayCurrency}
									values={[{ amount: asset.balance, currency: asset.assetCode }]}
								/>
							</span>
						)}
					</li>
				))}
			</ul>
			{collapsible && (
				<Button
					aria-expanded={expanded}
					className="mt-1 h-auto self-start p-0 text-xs font-medium"
					onClick={() => setExpanded(open => !open)}
					variant="link"
				>
					{expanded ? "Minimizar" : `Expandir (+${assets.length - COLLAPSED_ASSET_COUNT})`}
				</Button>
			)}
		</>
	);
}
