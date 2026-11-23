import { useState } from "react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Skeleton } from "@/components/ui/Skeleton";
import { NetworkSuggestionForm } from "./NetworkSuggestionForm";
import { useNetworks } from "./useNetworks";

const SUGGEST_VALUE = "__suggest-network__";

export function NetworkPicker({
	disabled,
	label = "Rede",
	onChange,
	placeholder = "Ex: Ethereum",
	value,
}: {
	disabled?: boolean;
	label?: string;
	onChange: (networkId: string | null) => void;
	placeholder?: string;
	value: string | null;
}) {
	const networks = useNetworks();
	const [suggesting, setSuggesting] = useState(false);
	if (networks.isPending) return <Skeleton className="h-16" />;
	if (networks.isError) return <p role="alert">Não foi possível carregar as redes.</p>;
	const options = [
		{ label: "Sugerir nova rede", special: true, value: SUGGEST_VALUE },
		...(networks.data ?? [])
			.filter(network => network.status === "APPROVED" || network.status === "PENDING")
			.map(network => ({
				label: network.status === "PENDING" ? `${network.name} (pendente)` : network.name,
				value: network.id,
			})),
	];
	return (
		<div className="grid gap-3">
			<CustomSelect
				autoSelectSingle={false}
				disabled={disabled}
				label={label}
				onValueChange={id => {
					if (id === SUGGEST_VALUE) return setSuggesting(true);
					setSuggesting(false);
					onChange(id);
				}}
				options={options}
				placeholder={placeholder}
				searchable
				value={value ?? undefined}
			/>
			{suggesting && !disabled && (
				<NetworkSuggestionForm
					onCancel={() => setSuggesting(false)}
					onSuggested={id => {
						setSuggesting(false);
						onChange(id);
					}}
				/>
			)}
		</div>
	);
}
