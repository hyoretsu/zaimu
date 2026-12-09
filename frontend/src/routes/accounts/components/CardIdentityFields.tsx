import { CARD_NETWORKS, type CardNetwork } from "@zaimu/finance/card-identity";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { FormField } from "@/components/ui/FormField";
import { FormSection } from "@/components/ui/FormSection";
import { CARD_NETWORK_LABELS } from "@/lib/card-network";

const networkOptions = CARD_NETWORKS.map(network => ({
	label: CARD_NETWORK_LABELS[network],
	value: network,
}));

/** Network and last four digits printed on the card; bank sync fills them when the bank reports them. */
export function CardIdentityFields({
	lastFourDigits,
	network,
	onLastFourDigitsChange,
	onNetworkChange,
}: {
	lastFourDigits: string;
	network: "" | CardNetwork;
	onLastFourDigitsChange: (value: string) => void;
	onNetworkChange: (value: "" | CardNetwork) => void;
}) {
	return (
		<FormSection collapsible={false} title="Cartão">
			<div className="grid gap-4 sm:grid-cols-2">
				<CustomSelect
					label="Bandeira"
					onValueChange={value => onNetworkChange(value as CardNetwork)}
					options={networkOptions}
					placeholder="Selecione a bandeira"
					sortOptions={false}
					value={network}
				/>
				<FormField
					autoComplete="off"
					id="card-last-four-digits"
					inputMode="numeric"
					label="Final do cartão"
					name="card-last-four-digits"
					onChange={event => {
						const digits = event.currentTarget.value.replace(/\D/g, "");
						// A pasted full number keeps its last four digits; typing stops at four.
						const pasted = digits.length - lastFourDigits.length > 1;
						onLastFourDigitsChange(pasted ? digits.slice(-4) : digits.slice(0, 4));
					}}
					pattern="[0-9]{4}"
					placeholder="1234"
					type="text"
					value={lastFourDigits}
				/>
			</div>
		</FormSection>
	);
}
