import { useState } from "react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import {
	DEFAULT_CRYPTO_DISPLAY_PRECISION,
	MAX_CRYPTO_DISPLAY_PRECISION,
} from "@/lib/crypto-display-precision";
import { showToast } from "@/stores";
import { useCryptoDisplayPrecisionStore } from "@/stores/crypto-display-precision";

const options = Array.from({ length: MAX_CRYPTO_DISPLAY_PRECISION + 1 }, (_, digits) => ({
	label: digits === DEFAULT_CRYPTO_DISPLAY_PRECISION ? `${digits} (padrão)` : String(digits),
	value: String(digits),
}));

export function CryptoPrecisionSettings() {
	const precision = useCryptoDisplayPrecisionStore(state => state.precision);
	const setPrecision = useCryptoDisplayPrecisionStore(state => state.setPrecision);
	const [saving, setSaving] = useState(false);
	return (
		<section className="card space-y-3 p-4">
			<CustomSelect
				disabled={saving}
				label="Casas decimais de criptomoedas"
				onValueChange={value => {
					setSaving(true);
					void setPrecision(Number(value))
						.then(() => showToast("Precisão de criptomoedas atualizada", "positive"))
						.catch(error =>
							showToast(
								error instanceof Error ? error.message : "Não foi possível salvar",
								"negative",
							),
						)
						.finally(() => setSaving(false));
				}}
				options={options}
				placeholder="6 (padrão)"
				value={String(precision)}
			/>
			<p className="text-muted-foreground text-sm">
				Máximo de casas decimais exibidas para criptomoedas. Transferências mostram toda a precisão
				conhecida. Fica salvo neste dispositivo.
			</p>
		</section>
	);
}
