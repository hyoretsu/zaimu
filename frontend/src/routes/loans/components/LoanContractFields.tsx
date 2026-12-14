import { shiftMonths } from "@zaimu/finance/financial-indicators";
import type { LoanContractTerms } from "@zaimu/finance/loan-contract";
import { LuPlus } from "react-icons/lu";
import { CurrencySelect } from "@/components/currency/CurrencySelect";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateField } from "@/components/ui/DateField";
import { FormFieldRow } from "@/components/ui/FormFieldRow";
import { FormSection } from "@/components/ui/FormSection";
import { MoneyField } from "@/components/ui/MoneyField";
import { NumericField } from "@/components/ui/NumericField";
import { PercentageField } from "@/components/ui/PercentageField";
import { showToast } from "@/stores";
import { LoanChargeRow } from "./LoanChargeRow";
import { LoanManualRow } from "./LoanManualRow";
import { LoanRateFields } from "./LoanRateFields";
export function LoanContractFields({
	value,
	onChange,
	idPrefix = "",
	hideCurrency = false,
	hideCounting = false,
}: {
	value: LoanContractTerms;
	onChange: (value: LoanContractTerms) => void;
	/** Distinguishes field ids when several contracts are edited on one page. */
	idPrefix?: string;
	hideCurrency?: boolean;
	/** The lender's counting rules are known (institution configuration), so they are not asked per contract. */
	hideCounting?: boolean;
}) {
	const set = <K extends keyof LoanContractTerms>(key: K, v: LoanContractTerms[K]) =>
		onChange({ ...value, [key]: v });
	return (
		<>
			<FormFieldRow>
				{!hideCurrency && (
					<CurrencySelect onValueChange={v => set("currency", v)} value={value.currency} />
				)}
				<MoneyField
					currencyCode={value.currency}
					id={`${idPrefix}loan-principal`}
					label="Principal"
					onValueChange={v => set("principalAmount", Number(v))}
					required
					value={String(value.principalAmount || "")}
				/>
				<NumericField
					decimalScale={0}
					id={`${idPrefix}loan-installments`}
					label="Número de parcelas"
					onValueChange={v => set("totalInstallments", Number(v))}
					placeholder="80"
					required
					value={String(value.totalInstallments)}
				/>
				<CustomSelect
					label="Amortização"
					onValueChange={v => set("amortization", v as LoanContractTerms["amortization"])}
					options={[
						{ label: "PRICE - prestação fixa", value: "PRICE" },
						{ label: "SAC - amortização constante", value: "SAC" },
						{ label: "Cronograma manual", value: "MANUAL" },
					]}
					placeholder="Ex: PRICE"
					required
					value={value.amortization}
				/>
			</FormFieldRow>
			{!hideCounting && (
				<FormFieldRow>
					<CustomSelect
						label="Contagem dos juros"
						onValueChange={v => set("dayCount", v as NonNullable<LoanContractTerms["dayCount"]>)}
						options={[
							{ label: "Mensal (meses cheios)", value: "MONTHLY" },
							{ label: "Dias corridos (dias ÷ 30)", value: "ACTUAL_30" },
						]}
						placeholder="Ex: Mensal"
						value={value.dayCount ?? "MONTHLY"}
					/>
					<CheckboxField
						checkboxProps={{
							checked: value.workingDueDate ?? false,
							onCheckedChange: checked => set("workingDueDate", checked === true),
						}}
					>
						Vencimento em fim de semana vai para a segunda
					</CheckboxField>
				</FormFieldRow>
			)}
			<FormFieldRow>
				<DateField
					id={`${idPrefix}contract-start`}
					label="Início"
					name={`${idPrefix}contract-start`}
					onValueChange={v => set("startDate", v)}
					required
					value={value.startDate}
				/>
				<DateField
					id={`${idPrefix}contract-first-due`}
					label="Primeiro vencimento"
					name={`${idPrefix}contract-first-due`}
					onValueChange={v => set("firstDueDate", v)}
					required
					value={value.firstDueDate}
				/>
			</FormFieldRow>
			<FormSection
				defaultExpanded
				summary={
					value.rate.indicator ??
					`${value.rate.fixedRate ?? 0}% ${value.rate.fixedPeriod === "YEARLY" ? "ao ano" : "ao mês"}`
				}
				title="Juros e correção"
			>
				<LoanRateFields idPrefix={idPrefix} onChange={v => set("rate", v)} value={value.rate} />
			</FormSection>
			<FormSection summary={`${value.graceMonths} meses de carência`} title="Carência e atraso">
				<FormFieldRow>
					<NumericField
						decimalScale={0}
						id={`${idPrefix}loan-grace`}
						label="Meses de carência"
						onValueChange={v => set("graceMonths", Number(v))}
						placeholder="3"
						value={String(value.graceMonths)}
					/>
					<CustomSelect
						label="Juros na carência"
						onValueChange={v => set("graceInterest", v as LoanContractTerms["graceInterest"])}
						options={[
							{ label: "Pagar juros", value: "PAY" },
							{ label: "Capitalizar juros", value: "CAPITALIZE" },
						]}
						placeholder="Ex: Pagar juros"
						value={value.graceInterest}
					/>
					<PercentageField
						id={`${idPrefix}loan-late-fine`}
						label="Multa por atraso"
						onValueChange={v => set("lateFinePercent", Number(v))}
						placeholder="2%"
						value={String(value.lateFinePercent)}
					/>
					<PercentageField
						id={`${idPrefix}loan-late-rate`}
						label="Juros mensais por atraso"
						onValueChange={v => set("lateMonthlyPercent", Number(v))}
						placeholder="1%"
						value={String(value.lateMonthlyPercent)}
					/>
				</FormFieldRow>
			</FormSection>
			<FormSection summary={`${value.charges.length} encargos`} title="Seguros, tarifas e impostos">
				{value.charges.map((charge, index) => (
					<LoanChargeRow
						currency={value.currency}
						idPrefix={idPrefix}
						index={index}
						key={index}
						onChange={row =>
							set(
								"charges",
								value.charges.map((old, i) => (i === index ? row : old)),
							)
						}
						onRemove={() => {
							set(
								"charges",
								value.charges.filter((_, i) => i !== index),
							);
							showToast("Encargo removido do formulário", "info");
						}}
						value={charge}
					/>
				))}
				<Button
					onClick={() => {
						set("charges", [
							...value.charges,
							{ amount: 0, financed: true, name: "", recurring: false },
						]);
						showToast("Campo de encargo adicionado", "info");
					}}
					type="button"
					variant="outline"
				>
					<LuPlus />
					Adicionar encargo
				</Button>
			</FormSection>
			<CustomSelect
				label="Desconto por antecipação"
				onValueChange={v => set("discount", v as LoanContractTerms["discount"])}
				options={[
					{ label: "Valor presente pela taxa contratual", value: "PRESENT_VALUE" },
					{ label: "Sem desconto automático", value: "NO_DISCOUNT" },
				]}
				placeholder="Ex: Valor presente"
				value={value.discount}
			/>
			{value.amortization === "MANUAL" && (
				<FormSection
					defaultExpanded
					summary={`${value.manualSchedule?.length ?? 0} parcelas`}
					title="Cronograma manual"
				>
					{value.manualSchedule?.map((row, index) => (
						<LoanManualRow
							currency={value.currency}
							idPrefix={idPrefix}
							index={index}
							key={index}
							onChange={row =>
								set(
									"manualSchedule",
									value.manualSchedule!.map((old, i) => (i === index ? row : old)),
								)
							}
							onRemove={() => {
								const rows = value.manualSchedule!.filter((_, i) => i !== index);
								onChange({ ...value, manualSchedule: rows, totalInstallments: rows.length });
								showToast("Parcela removida do formulário", "info");
							}}
							value={row}
						/>
					))}
					<Button
						onClick={() => {
							const rows = [
								...(value.manualSchedule ?? []),
								{
									charges: 0,
									dueDate: shiftMonths(
										value.firstDueDate,
										value.manualSchedule?.length ?? 0,
									),
									interest: 0,
									principal: 0,
								},
							];
							onChange({ ...value, manualSchedule: rows, totalInstallments: rows.length });
							showToast("Campo de parcela adicionado", "info");
						}}
						type="button"
						variant="outline"
					>
						<LuPlus />
						Adicionar parcela
					</Button>
				</FormSection>
			)}
		</>
	);
}
