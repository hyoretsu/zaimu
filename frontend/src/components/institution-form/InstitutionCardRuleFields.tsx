import type { InstitutionCardRules } from "@zaimu/finance/institution-card-rules";
import { CurrencySelect } from "@/components/currency";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { FormFieldRow } from "@/components/ui/FormFieldRow";
import { NumericField } from "@/components/ui/NumericField";
import { PercentageField } from "@/components/ui/PercentageField";

export function InstitutionCardRuleFields({
	value,
	onChange,
}: {
	value: InstitutionCardRules;
	onChange: (value: InstitutionCardRules) => void;
}) {
	const reward = value.cashback;
	const setReward = (patch: Partial<NonNullable<InstitutionCardRules["cashback"]>>) => {
		if (reward) onChange({ ...value, cashback: { ...reward, ...patch } });
	};
	return (
		<div className="space-y-4">
			<CustomSelect
				label="Troca do vencimento"
				onValueChange={mode =>
					onChange({ ...value, transitionMode: mode as "EXTRA_CYCLE" | "NEXT_CYCLE" })
				}
				options={[
					{ label: "Aplicar no próximo ciclo mensal", value: "NEXT_CYCLE" },
					{ label: "Permitir ciclo extra no mesmo mês", value: "EXTRA_CYCLE" },
				]}
				placeholder="Ex: Próximo ciclo mensal"
				value={value.transitionMode ?? "NEXT_CYCLE"}
			/>
			<CustomSelect
				label="Parcelas após troca do vencimento"
				onValueChange={mode =>
					onChange({ ...value, installmentMode: mode as "PER_CYCLE" | "PER_MONTH" })
				}
				options={[
					{ label: "Uma parcela por mês", value: "PER_MONTH" },
					{ label: "Uma parcela por ciclo", value: "PER_CYCLE" },
				]}
				placeholder="Ex: Uma parcela por mês"
				value={value.installmentMode ?? "PER_MONTH"}
			/>
			<CheckboxField
				checkboxProps={{
					checked: value.workingDueDate,
					onCheckedChange: checked => onChange({ ...value, workingDueDate: checked === true }),
				}}
			>
				Ajustar vencimento para dia útil
			</CheckboxField>
			<CheckboxField
				checkboxProps={{
					checked: !!value.loan,
					onCheckedChange: checked =>
						onChange({
							...value,
							loan: checked === true ? { dayCount: "MONTHLY", workingDueDate: false } : null,
						}),
				}}
			>
				Empréstimos têm regras conhecidas
			</CheckboxField>
			{value.loan && (
				<FormFieldRow>
					<CustomSelect
						label="Contagem dos juros do empréstimo"
						onValueChange={dayCount =>
							onChange({
								...value,
								loan: { ...value.loan!, dayCount: dayCount as "MONTHLY" | "ACTUAL_30" },
							})
						}
						options={[
							{ label: "Mensal (meses cheios)", value: "MONTHLY" },
							{ label: "Dias corridos (dias ÷ 30)", value: "ACTUAL_30" },
						]}
						placeholder="Ex: Dias corridos"
						value={value.loan.dayCount}
					/>
					<CheckboxField
						checkboxProps={{
							checked: value.loan.workingDueDate,
							onCheckedChange: checked =>
								onChange({
									...value,
									loan: { ...value.loan!, workingDueDate: checked === true },
								}),
						}}
					>
						Vencimento do empréstimo em fim de semana vai para a segunda
					</CheckboxField>
				</FormFieldRow>
			)}
			<CheckboxField
				checkboxProps={{
					checked: reward !== null,
					onCheckedChange: checked =>
						onChange({
							...value,
							cashback:
								checked === true
									? {
											conversionAmount: null,
											conversionPoints: null,
											kind: "CASHBACK",
											rate: 1,
											yieldPeriod: null,
											yieldReferencePercentage: null,
											yieldReferenceRate: null,
										}
									: null,
						}),
				}}
			>
				Cartões oferecem cashback ou pontos
			</CheckboxField>
			{reward && (
				<>
					<CustomSelect
						label="Tipo de recompensa"
						onValueChange={kind =>
							setReward({
								assetCode: undefined,
								conversionAmount: null,
								conversionPoints: null,
								kind: kind as "CASHBACK" | "POINTS",
							})
						}
						options={[
							{ label: "Cashback em dinheiro", value: "CASHBACK" },
							{ label: "Pontos", value: "POINTS" },
						]}
						placeholder="Ex: Cashback em dinheiro"
						value={reward.kind}
					/>
					{reward.kind === "CASHBACK" && (
						<div className="grid gap-4">
							<CheckboxField
								checkboxProps={{
									checked: !reward.assetCode,
									onCheckedChange: checked =>
										setReward({ assetCode: checked === true ? undefined : "BTC" }),
								}}
							>
								Receber cashback na moeda do cartão
							</CheckboxField>
							{reward.assetCode && (
								<CurrencySelect
									allowCrypto
									label="Ativo do cashback"
									onValueChange={assetCode => setReward({ assetCode })}
									value={reward.assetCode}
								/>
							)}
							<p className="text-muted-foreground text-xs">
								O cashback em outro ativo usa a cotação da data da compra. O saldo permanece
								nesse ativo.
							</p>
						</div>
					)}
					{reward.kind === "CASHBACK" ? (
						<PercentageField
							id="institution-reward-rate"
							label="Cashback"
							onValueChange={rate => setReward({ rate: Number(rate) })}
							placeholder="1,50%"
							required
							value={String(reward.rate || "")}
						/>
					) : (
						<NumericField
							id="institution-reward-rate"
							label="Pontos a cada 100 unidades da moeda do cartão gastas"
							onValueChange={rate => setReward({ rate: Number(rate) })}
							placeholder="100"
							required
							value={String(reward.rate || "")}
						/>
					)}
					{reward.kind === "POINTS" && (
						<>
							<CheckboxField
								checkboxProps={{
									checked: reward.conversionPoints !== null,
									onCheckedChange: checked =>
										setReward({
											conversionAmount: checked === true ? 10 : null,
											conversionPoints: checked === true ? 1000 : null,
										}),
								}}
							>
								Converter pontos para exibição monetária
							</CheckboxField>
							{reward.conversionPoints !== null && (
								<FormFieldRow className="sm:grid-cols-2">
									<NumericField
										id="institution-conversion-points"
										label="Pontos da conversão"
										onValueChange={points =>
											setReward({ conversionPoints: Number(points) })
										}
										placeholder="1.000"
										required
										value={String(reward.conversionPoints || "")}
									/>
									<NumericField
										id="institution-conversion-amount"
										label="Valor na moeda da conta"
										onValueChange={amount =>
											setReward({ conversionAmount: Number(amount) })
										}
										placeholder="10,00"
										required
										value={String(reward.conversionAmount || "")}
									/>
								</FormFieldRow>
							)}
						</>
					)}
					<CheckboxField
						checkboxProps={{
							checked: reward.yieldPeriod !== null,
							onCheckedChange: checked =>
								setReward({
									yieldPeriod: checked === true ? "YEARLY" : null,
									yieldReferencePercentage: checked === true ? 100 : null,
									yieldReferenceRate: checked === true ? 10 : null,
								}),
						}}
					>
						Recompensa rende ao longo do tempo
					</CheckboxField>
					{reward.yieldPeriod !== null && (
						<div className="space-y-4">
							<FormFieldRow className="sm:grid-cols-2">
								<PercentageField
									id="institution-reward-yield-rate"
									label="Taxa de referência"
									onValueChange={rate => setReward({ yieldReferenceRate: Number(rate) })}
									placeholder="10%"
									required
									value={String(reward.yieldReferenceRate || "")}
								/>
								<PercentageField
									id="institution-reward-yield-percentage"
									label="Percentual da referência"
									onValueChange={percentage =>
										setReward({ yieldReferencePercentage: Number(percentage) })
									}
									placeholder="100%"
									required
									value={String(reward.yieldReferencePercentage || "")}
								/>
							</FormFieldRow>
							<CustomSelect
								label="Período do rendimento"
								onValueChange={period =>
									setReward({ yieldPeriod: period as "MONTHLY" | "YEARLY" })
								}
								options={[
									{ label: "Mensal", value: "MONTHLY" },
									{ label: "Anual", value: "YEARLY" },
								]}
								placeholder="Ex: Anual"
								value={reward.yieldPeriod}
							/>
						</div>
					)}
				</>
			)}
		</div>
	);
}
