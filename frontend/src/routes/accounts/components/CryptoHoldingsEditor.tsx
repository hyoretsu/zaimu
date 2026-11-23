import { LuPlus } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { assetKey } from "@/lib/account-assets";
import { CryptoHoldingRow } from "./CryptoHoldingRow";

export interface CryptoHoldingDraft {
	assetCode: string;
	balance: string;
	/** Stable identity of the row while editing. */
	key: string;
	networkId: string | null;
}

export const newCryptoHolding = (): CryptoHoldingDraft => ({
	assetCode: "",
	balance: "",
	key: crypto.randomUUID(),
	networkId: null,
});

/** Error message for the first invalid row, or null when every holding is complete and unique. */
export function validateCryptoHoldings(holdings: CryptoHoldingDraft[]) {
	const seen = new Set<string>();
	for (const holding of holdings) {
		if (!holding.assetCode || !holding.networkId) return "Informe o ativo e a rede de cada saldo.";
		const key = assetKey(holding.assetCode, holding.networkId);
		if (seen.has(key)) return "O mesmo ativo não pode repetir na mesma rede.";
		seen.add(key);
	}
	return null;
}

/** Opening balances of a crypto account: one row per (asset, network). */
export function CryptoHoldingsEditor({
	holdings,
	onChange,
}: {
	holdings: CryptoHoldingDraft[];
	onChange: (holdings: CryptoHoldingDraft[]) => void;
}) {
	return (
		<div className="grid gap-3">
			<p className="text-sm font-medium">Ativos e redes</p>
			{holdings.map((holding, index) => (
				<CryptoHoldingRow
					holding={holding}
					index={index}
					key={holding.key}
					onChange={patch =>
						onChange(
							holdings.map(item => (item.key === holding.key ? { ...item, ...patch } : item)),
						)
					}
					onRemove={() => onChange(holdings.filter(item => item.key !== holding.key))}
				/>
			))}
			<Button
				className="w-fit cursor-pointer"
				onClick={() => onChange([...holdings, newCryptoHolding()])}
				size="sm"
				type="button"
				variant="outline"
			>
				<LuPlus />
				Adicionar ativo
			</Button>
		</div>
	);
}
