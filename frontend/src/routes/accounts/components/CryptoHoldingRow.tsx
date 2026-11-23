import { cryptoAssets } from "@zaimu/finance/crypto-assets";
import { LuTrash2 } from "react-icons/lu";
import { CurrencySelect } from "@/components/currency";
import { NetworkPicker } from "@/components/network-suggestions";
import { AssetAmountField } from "@/components/ui/AssetAmountField";
import { Button } from "@/components/ui/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import type { CryptoHoldingDraft } from "./CryptoHoldingsEditor";

const cryptoCodes = cryptoAssets.map(asset => asset.code);

export function CryptoHoldingRow({
	holding,
	index,
	onChange,
	onRemove,
}: {
	holding: CryptoHoldingDraft;
	index: number;
	onChange: (patch: Partial<CryptoHoldingDraft>) => void;
	onRemove: () => void;
}) {
	return (
		<div className="bg-muted/35 grid gap-4 rounded-2xl border p-4">
			<div className="flex items-start gap-2">
				<div className="grid min-w-0 flex-1 gap-4 sm:grid-cols-2">
					<CurrencySelect
						allowCrypto
						currencies={cryptoCodes}
						label="Ativo"
						onValueChange={assetCode => onChange({ assetCode })}
						value={holding.assetCode}
					/>
					<NetworkPicker
						onChange={networkId => onChange({ networkId })}
						value={holding.networkId}
					/>
				</div>
				<Tooltip>
					<TooltipTrigger asChild>
						<Button
							aria-label={`Remover ativo ${index + 1}`}
							className="mt-7 shrink-0 cursor-pointer"
							onClick={onRemove}
							size="icon-sm"
							type="button"
							variant="outline"
						>
							<LuTrash2 />
						</Button>
					</TooltipTrigger>
					<TooltipContent>Remover</TooltipContent>
				</Tooltip>
			</div>
			{holding.assetCode && (
				<AssetAmountField
					assetCode={holding.assetCode}
					id={`crypto-holding-balance-${holding.key}`}
					label="Saldo inicial"
					onValueChange={balance => onChange({ balance })}
					value={holding.balance}
				/>
			)}
		</div>
	);
}
