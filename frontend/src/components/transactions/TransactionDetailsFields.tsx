import { isCryptoAsset } from "@zaimu/finance/money";
import { CurrencySelect, FinancialFeeFields } from "@/components/currency";
import { NetworkPicker } from "@/components/network-suggestions";
import { StorePicker } from "@/components/stores";
import { TagPicker } from "@/components/tags";
import { AssetAmountField } from "@/components/ui/AssetAmountField";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateField } from "@/components/ui/DateField";
import { FormField } from "@/components/ui/FormField";
import { FormFieldRow } from "@/components/ui/FormFieldRow";
import { GlassSegmented } from "@/components/ui/GlassSegmented";
import { MoneyField } from "@/components/ui/MoneyField";
import { NumericField } from "@/components/ui/NumericField";
import { TimeField } from "@/components/ui/TimeField";
import type { FinancialFee, Transaction } from "@/lib/api";
import type { AssetKind } from "./crypto-sides";
import { TransactionConversionPreview } from "./TransactionConversionPreview";

interface NetworkSide {
	label: string;
	onChange: (networkId: string) => void;
	value: string;
}

/** Everything the chosen accounts impose on assets, networks and fees; absent while no account decides it. */
export interface TransactionCryptoSides {
	assetKind?: AssetKind;
	destinationAssetKind?: AssetKind;
	destinationNetwork?: NetworkSide;
	/** `null` hides the fees (a crypto income has no origin to debit). */
	feeAssetKind?: AssetKind | null;
	feeDefaultNetworkId?: string;
	originNetwork?: NetworkSide;
}

type TransactionFormType = Transaction["type"] | "YIELD";

const typeOptions = (includeYield: boolean) => [
	{ color: "#34d399", label: "Entrada", value: "INCOME" as const },
	{ color: "#fb7185", label: "Saída", value: "EXPENSE" as const },
	...(includeYield ? [{ color: "#fbbf24", label: "Rendimento", value: "YIELD" as const }] : []),
	{ color: "oklch(0.76 0.17 285)", label: "Transferência", value: "TRANSFER" as const },
];

/** Principal of a debit that already includes its fees; fees paid in another asset are separate debits. */
function principalWithoutFees(amount: string, fees: FinancialFee[], currencyCode: string) {
	const total = Number(amount);
	const feeTotal = fees.reduce((sum, fee) => {
		if (fee.assetCode && fee.assetCode !== currencyCode) return sum;
		return (
			sum + (fee.type === "PERCENTAGE" ? (total * Number(fee.amount)) / 100 : Number(fee.amount) || 0)
		);
	}, 0);
	return String(Math.max(0, total - feeTotal));
}

export function TransactionDetailsFields({
	amount,
	appearance = "default",
	amountIsPoints = false,
	counterpart = null,
	counterpartCurrency,
	counterpartIsPoints = false,
	counterpartValue = "",
	cryptoSides,
	onCounterpartChange,
	onDestinationCurrencyChange,
	onDestinationAmountChange,
	destinationAmount = "",
	paymentCurrency,
	paymentAmount = "",
	onPaymentAmountChange,
	currencyCode = "BRL",
	bookingCurrency = currencyCode,
	onCurrencyChange,
	fees = [],
	feesIncludedInAmount = false,
	onFeesChange,
	date,
	description,
	lockContractFields = false,
	onAmountChange,
	onDateChange,
	onIsHiddenChange,
	onTimeChange,
	onDescriptionChange,
	onStoreNameChange,
	onTagsChange,
	onTypeChange,
	showDescription = true,
	showTags = true,
	showStore = false,
	storeName,
	isHidden = false,
	includeYield = false,
	showType = true,
	tags,
	time,
	type,
}: {
	amount: string;
	/** `glass` matches the dark glass dialogs (segmented type, glass selects and pickers). */
	appearance?: "default" | "glass";
	amountIsPoints?: boolean;
	counterpart?: "destination" | "payment" | null;
	counterpartCurrency?: string;
	counterpartIsPoints?: boolean;
	counterpartValue?: string;
	cryptoSides?: TransactionCryptoSides;
	onDestinationCurrencyChange?: (value: string) => void;
	onDestinationAmountChange?: (value: string) => void;
	destinationAmount?: string;
	onCounterpartChange?: (value: string) => void;
	paymentCurrency?: string;
	paymentAmount?: string;
	onPaymentAmountChange?: (value: string) => void;
	currencyCode?: string;
	bookingCurrency?: string;
	onCurrencyChange?: (value: string) => void;
	fees?: FinancialFee[];
	/** The amount already contains the fees (e.g. a bank statement debit), so the received-amount suggestion must not add them again. */
	feesIncludedInAmount?: boolean;
	onFeesChange?: (value: FinancialFee[]) => void;
	date: string;
	description: string;
	/** Value, asset, type, date and fees are defined elsewhere (a loan contract) and read-only. */
	lockContractFields?: boolean;
	onAmountChange: (amount: string) => void;
	onDateChange: (date: string) => void;
	onIsHiddenChange?: (isHidden: boolean) => void;
	onTimeChange: (time: string) => void;
	onDescriptionChange: (description: string) => void;
	onStoreNameChange: (storeName: string) => void;
	onTagsChange: (tags: string[]) => void;
	onTypeChange: (type: TransactionFormType) => void;
	showDescription?: boolean;
	showTags?: boolean;
	showStore?: boolean;
	storeName: string;
	isHidden?: boolean;
	includeYield?: boolean;
	showType?: boolean;
	tags: string[];
	time: string;
	type: TransactionFormType;
}) {
	const showDestinationCurrency = Boolean(onDestinationCurrencyChange) && !counterpartIsPoints;
	const glass = appearance === "glass";

	return (
		<>
			{showType ? (
				glass ? (
					<GlassSegmented
						disabled={lockContractFields}
						label="Tipo"
						onValueChange={onTypeChange}
						options={typeOptions(includeYield)}
						required
						value={type}
					/>
				) : (
					<CustomSelect
						disabled={lockContractFields}
						label="Tipo"
						onValueChange={value => onTypeChange(value as TransactionFormType)}
						options={typeOptions(includeYield).map(({ label, value }) => ({ label, value }))}
						placeholder="Selecione o tipo"
						required
						value={type}
					/>
				)
			) : null}
			{showDescription ? (
				<FormFieldRow className="grid-cols-1">
					<FormField
						autoComplete="off"
						id="transaction-description"
						label="Descrição"
						name="description"
						onChange={event => onDescriptionChange(event.currentTarget.value)}
						placeholder="Ex: Mercado do mês"
						type="text"
						value={description}
					/>
				</FormFieldRow>
			) : null}
			{showStore ? (
				<FormFieldRow className="grid-cols-1">
					<StorePicker
						appearance={glass ? "flow" : "default"}
						onValueChange={onStoreNameChange}
						value={storeName}
					/>
				</FormFieldRow>
			) : null}
			{showDestinationCurrency && onDestinationCurrencyChange ? (
				<FormFieldRow className="grid-cols-2">
					{onCurrencyChange ? (
						<CurrencySelect
							allowCrypto={type !== "YIELD"}
							assetKind={cryptoSides?.assetKind}
							label="Ativo da transação"
							onValueChange={onCurrencyChange}
							value={currencyCode}
						/>
					) : null}
					<CurrencySelect
						allowCrypto
						assetKind={cryptoSides?.destinationAssetKind}
						label="Ativo de destino"
						onValueChange={onDestinationCurrencyChange}
						value={counterpartCurrency ?? currencyCode}
					/>
				</FormFieldRow>
			) : null}
			<FormFieldRow className={showDestinationCurrency ? "grid-cols-1" : "max-sm:grid-cols-1"}>
				{onCurrencyChange && !showDestinationCurrency ? (
					<CurrencySelect
						allowCrypto={type !== "YIELD"}
						assetKind={cryptoSides?.assetKind}
						disabled={lockContractFields}
						label="Ativo da transação"
						onValueChange={onCurrencyChange}
						value={currencyCode}
					/>
				) : null}
				{amountIsPoints ? (
					<NumericField
						disabled={lockContractFields}
						id="transaction-amount"
						label="Pontos gastos"
						onValueChange={onAmountChange}
						placeholder="10.000"
						required
						value={amount}
					/>
				) : (
					<AssetAmountField
						assetCode={currencyCode}
						disabled={lockContractFields}
						id="transaction-amount"
						label="Valor"
						onValueChange={onAmountChange}
						required
						value={amount}
					/>
				)}
			</FormFieldRow>
			{cryptoSides?.originNetwork ? (
				<NetworkPicker
					label={cryptoSides.originNetwork.label}
					onChange={networkId => cryptoSides.originNetwork?.onChange(networkId ?? "")}
					value={cryptoSides.originNetwork.value || null}
				/>
			) : null}
			{cryptoSides?.destinationNetwork ? (
				<NetworkPicker
					label={cryptoSides.destinationNetwork.label}
					onChange={networkId => cryptoSides.destinationNetwork?.onChange(networkId ?? "")}
					value={cryptoSides.destinationNetwork.value || null}
				/>
			) : null}
			{!counterpart && onDestinationAmountChange && counterpartCurrency !== currencyCode && (
				<div className="space-y-2">
					<AssetAmountField
						assetCode={counterpartCurrency ?? currencyCode}
						id="transaction-destination-amount"
						label="Valor recebido"
						onValueChange={onDestinationAmountChange}
						required
						value={destinationAmount}
					/>
					{!isCryptoAsset(currencyCode) && !isCryptoAsset(counterpartCurrency ?? currencyCode) && (
						<TransactionConversionPreview
							amount={
								feesIncludedInAmount
									? principalWithoutFees(amount, fees, currencyCode)
									: amount
							}
							bookingCurrency={bookingCurrency}
							date={date}
							fees={feesIncludedInAmount ? [] : fees}
							onUse={onDestinationAmountChange}
							sourceCurrency={currencyCode}
							targetCurrency={counterpartCurrency ?? currencyCode}
						/>
					)}
				</div>
			)}
			{counterpart && onCounterpartChange ? (
				counterpartIsPoints ? (
					<NumericField
						id="transaction-counterpart-amount"
						label="Pontos recebidos"
						onValueChange={onCounterpartChange}
						placeholder="10.000"
						required
						value={counterpartValue}
					/>
				) : (
					<AssetAmountField
						assetCode={counterpartCurrency ?? currencyCode}
						id="transaction-counterpart-amount"
						label={counterpart === "payment" ? "Valor creditado na fatura" : "Valor recebido"}
						onValueChange={onCounterpartChange}
						required
						value={counterpartValue}
					/>
				)
			) : null}
			{!counterpart &&
				paymentCurrency &&
				(currencyCode !== paymentCurrency || bookingCurrency !== paymentCurrency) &&
				onPaymentAmountChange && (
					<div className="space-y-2">
						<MoneyField
							currencyCode={paymentCurrency}
							id="transaction-payment-amount"
							label="Valor creditado na fatura"
							onValueChange={onPaymentAmountChange}
							required={isCryptoAsset(currencyCode)}
							value={paymentAmount}
						/>
						<p className="text-muted-foreground text-xs">
							Informe valor efetivo ou deixe conversão automática.
						</p>
						{!isCryptoAsset(currencyCode) && (
							<TransactionConversionPreview
								amount={amount}
								bookingCurrency={bookingCurrency}
								date={date}
								fees={fees}
								onUse={onPaymentAmountChange}
								sourceCurrency={currencyCode}
								targetCurrency={paymentCurrency}
							/>
						)}
					</div>
				)}
			<FormFieldRow>
				<DateField
					disabled={lockContractFields}
					id="transaction-date"
					label="Data"
					name="date"
					onValueChange={onDateChange}
					required
					value={date}
				/>
				<TimeField
					id="transaction-time"
					label="Horário"
					name="time"
					onValueChange={onTimeChange}
					placeholder="14:30"
					value={time}
				/>
			</FormFieldRow>
			{showTags ? (
				<TagPicker
					aiContext={{ currency: currencyCode, description, merchant: storeName }}
					appearance={glass ? "flow" : "default"}
					onValueChange={onTagsChange}
					value={tags}
				/>
			) : null}
			{onIsHiddenChange ? (
				<CheckboxField
					align="start"
					checkboxProps={{
						checked: isHidden,
						id: "transaction-is-hidden",
						onCheckedChange: checked => onIsHiddenChange(checked === true),
					}}
				>
					<span className="text-foreground-muted font-medium">Ocultar na lista do dia</span>
				</CheckboxField>
			) : null}
			{onFeesChange && !lockContractFields && cryptoSides?.feeAssetKind !== null ? (
				<FinancialFeeFields
					assetKind={cryptoSides?.feeAssetKind}
					baseAmount={amount || "0"}
					currencyCode={currencyCode}
					defaultNetworkId={cryptoSides?.feeDefaultNetworkId}
					fees={fees}
					onChange={onFeesChange}
					selectableAsset
				/>
			) : null}
		</>
	);
}
