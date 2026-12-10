import "@/index.css";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CurrencyMenu } from "@/components/transactions/NewTransactionDialog/CurrencyMenu";
import { OptionPicker } from "@/components/transactions/NewTransactionDialog/OptionPicker";
import { useCurrencyStore } from "@/stores/currency";

const options = ["Bradesco", "Inter", "Mercado Pago", "Nubank", "PicPay", "Will Bank"].map(label => ({
	avatar: { color: "#a78bfa", initial: label.charAt(0) },
	description: "2 cartões seus",
	label,
	value: label,
}));

useCurrencyStore.setState({
	currencies: ["BRL", "USD", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "CNY", "MXN"],
});

function OptionPickerScrollFixture() {
	const [value, setValue] = useState("");
	return (
		<main
			className="mx-auto w-full max-w-[450px]"
			style={{
				marginTop: location.search.includes("plain") ? "max(0px, calc(100dvh - 200px))" : undefined,
			}}
		>
			{location.search.includes("currency") ? (
				<CurrencyMenu
					allowCrypto={false}
					label="Moeda"
					onValueChange={setValue}
					value={value || "BRL"}
				/>
			) : (
				<OptionPicker
					id="institution"
					label="Instituição"
					onValueChange={setValue}
					options={options}
					placeholder="Selecione a instituição"
					searchable={!location.search.includes("plain")}
					value={value}
				/>
			)}
			<output data-testid="value">{value}</output>
		</main>
	);
}

createRoot(document.getElementById("root")!).render(<OptionPickerScrollFixture />);
