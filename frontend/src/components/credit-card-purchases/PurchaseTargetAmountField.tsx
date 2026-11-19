import { TransactionConversionPreview } from "@/components/transactions/TransactionConversionPreview";
import { MoneyField } from "@/components/ui/MoneyField";

export function PurchaseTargetAmountField({
	date,
	disabled = false,
	id,
	onValueChange,
	rawValueName,
	sourceAmount,
	sourceCurrency,
	targetCurrency,
	value,
}: {
	date: string;
	disabled?: boolean;
	id: string;
	onValueChange: (value: string) => void;
	rawValueName?: string;
	sourceAmount: string;
	sourceCurrency: string;
	targetCurrency: string;
	value: string;
}) {
	if (sourceCurrency === targetCurrency) return null;
	return (
		<div className="space-y-2">
			<MoneyField
				currencyCode={targetCurrency}
				disabled={disabled}
				id={id}
				label={`Valor em ${targetCurrency}`}
				onValueChange={onValueChange}
				rawValueName={rawValueName}
				value={value}
			/>
			<p className="text-muted-foreground text-xs">
				Informe o valor alvo ou deixe vazio para conversão automática.
			</p>
			{!disabled ? (
				<TransactionConversionPreview
					amount={sourceAmount}
					bookingCurrency={sourceCurrency}
					date={date}
					fees={[]}
					onUse={onValueChange}
					sourceCurrency={sourceCurrency}
					targetCurrency={targetCurrency}
				/>
			) : null}
		</div>
	);
}
