import { useQuery } from "@tanstack/react-query";
import type { CardNetwork } from "@zaimu/finance/card-identity";
import {
	assertCalendarPeriod,
	type CardCalendarPeriod,
	currentDateKey,
	normalizeCardCalendar,
	previewCalendarTransition,
} from "@zaimu/finance/credit-card";
import { countryCurrency } from "@zaimu/finance/currency-preference";
import { resolveInstitutionCardRules } from "@zaimu/finance/institution-card-rules";
import { isCryptoAsset } from "@zaimu/finance/money";
import { pickTaxModes, resolveTaxModes } from "@zaimu/finance/yield-tax";
import { type SyntheticEvent, useState } from "react";
import { LuEye, LuEyeOff, LuPencil, LuPlus, LuTrash2 } from "react-icons/lu";
import { currencyLabel, CurrencySelect } from "@/components/currency";
import { AccountNicknameField, CreateForField, useAccountNicknameDraft } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { CustomSelect } from "@/components/ui/CustomSelect";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/Dialog";
import { FormField } from "@/components/ui/FormField";
import { FormSection } from "@/components/ui/FormSection";
import { MoneyField } from "@/components/ui/MoneyField";
import { NumericField } from "@/components/ui/NumericField";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useDialogCloseReset } from "@/hooks/use-dialog-close-reset";
import { ACCOUNT_TYPE_OPTIONS, offeredAccountTypes } from "@/lib/account-types";
import type { FinancialAccount, FinancialInstitution } from "@/lib/api";
import { asCardNetwork } from "@/lib/card-network";
import { dataService } from "@/lib/dataService";
import { runDialogSave } from "@/lib/dialog-save";
import {
	institutionChoiceOptions,
	institutionChoiceValue,
	parseInstitutionChoice,
} from "@/lib/financial-institution";
import { useCacheIdentity } from "@/lib/query-cache";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth";
import { useCurrencyStore } from "@/stores/currency";
import { AccountYieldFields } from "./AccountYieldFields";
import { BankIdentityFields } from "./BankIdentityFields";
import { CardCalendarTransitionFields } from "./CardCalendarTransitionFields";
import { CardIdentityFields } from "./CardIdentityFields";
import { CardPayerFields } from "./CardPayerFields";
import { RecalculateCurrentDayYieldDialog } from "./RecalculateCurrentDayYieldDialog";

const types = ACCOUNT_TYPE_OPTIONS;
const days = Array.from({ length: 31 }, (_, index) => ({
	label: `Dia ${index + 1}`,
	value: String(index + 1),
}));

type Draft = Parameters<typeof import("@/lib/dataService").dataService.accounts.create>[0];
type UpdateDraft = import("@/lib/dataService").FinancialAccountUpdateDraft;

export function CreateFinancialAccountDialog({
	contextual = false,
	account,
	defaultType,
	cardOnly = false,
	defaultInstitutionId,
	institutions: associatedInstitutions = [],
	manage,
	onCreate,
	onOpenChange,
	onUpdate,
	open: controlledOpen,
	pending,
	showTrigger = true,
	iconOnly = false,
	triggerClassName,
}: {
	account?: FinancialAccount;
	contextual?: boolean;
	defaultType?: FinancialAccount["type"];
	cardOnly?: boolean;
	defaultInstitutionId?: string | null;
	institutions?: FinancialInstitution[];
	/** Ações raras da conta em edição (ocultar e excluir), exibidas no rodapé. */
	manage?: {
		deleteConfirmation: string;
		hidden: boolean;
		onDelete?: () => void;
		onHide?: () => void;
	};
	rewardAccounts?: FinancialAccount[];
	onCreate: (data: Draft) => Promise<unknown>;
	onOpenChange?: (open: boolean) => void;
	onUpdate?: (id: string, data: UpdateDraft) => Promise<unknown>;
	open?: boolean;
	pending: boolean;
	showTrigger?: boolean;
	iconOnly?: boolean;
	/** Restyles the trigger button, e.g. to match a glass surface. */
	triggerClassName?: string;
}) {
	const identity = useCacheIdentity();
	const hasAccess = useAuthStore(state => state.isAuthenticated || state.isGuestMode);
	const catalog = useQuery({
		enabled: hasAccess,
		queryFn: () => dataService.financialInstitutions.getAll(),
		queryKey: ["institutions", identity],
	});
	const institutions = [
		...new Map(
			[...associatedInstitutions, ...(catalog.data ?? [])].map(item => [item.id, item]),
		).values(),
	];
	const initialInstitution = () => account?.institutionId ?? defaultInstitutionId ?? undefined;
	const initialCurrency = () => account?.creditCard?.currency ?? account?.yieldCurrency ?? "";
	const [selectedCurrency, setCurrency] = useState(initialCurrency);
	const [validationError, setValidationError] = useState<string | null>(null);
	const [selectedCountry, setCountry] = useState(account?.countryCode ?? undefined);
	const [internalOpen, setInternalOpen] = useState(false);
	const isGuestMode = useAuthStore(state => state.isGuestMode);
	const open = controlledOpen ?? internalOpen;
	const [institutionId, setInstitutionId] = useState<string | undefined>(initialInstitution);
	const [branchCode, setBranchCode] = useState(account?.branchCode ?? "");
	const [accountNumber, setAccountNumber] = useState(account?.accountNumber ?? "");
	const [institutionAlias, setInstitutionAlias] = useState<string | null>(
		account?.institutionAlias ?? null,
	);
	const institution = institutions.find(item => item.id === institutionId);
	const availableCountries = institution
		? [
				...new Set([
					...(institution.operatingCountryCodes ?? []),
					...(account?.countryCode ? [account.countryCode] : []),
				]),
			]
		: [];
	const countryCode =
		selectedCountry && availableCountries.includes(selectedCountry)
			? selectedCountry
			: availableCountries.length === 1
				? availableCountries[0]
				: undefined;
	const supportedCurrencies = useCurrencyStore(state => state.currencies);
	const userCurrency = useCurrencyStore(state => state.currency);
	const countryFiatCurrency = countryCode ? countryCurrency(countryCode, supportedCurrencies) : null;
	const countryNames = new Intl.DisplayNames(document.documentElement.lang || "pt-BR", { type: "region" });
	const [name, setName] = useDebouncedInput(account?.name ?? "", () => undefined);
	const nickname = useAccountNicknameDraft(account);
	const [type, setType] = useState<FinancialAccount["type"]>(
		account?.type ?? (cardOnly ? "CREDIT_CARD" : (defaultType ?? "CHECKING")),
	);
	const [ownerId, setOwnerId] = useState("");
	const isCrypto = type === "CRYPTO";
	const bankAccount = type === "CHECKING" || type === "SAVINGS";
	// Crypto accounts have no default currency and never earn yield.
	const earnsYield = type !== "CREDIT_CARD" && type !== "CRYPTO";
	const [paymentAccountId, setPaymentAccountId] = useState<string | null>(
		account?.creditCard?.paymentAccountId ?? null,
	);
	const [paymentSuggestionsEnabled, setPaymentSuggestionsEnabled] = useState(
		account?.creditCard?.paymentSuggestionsEnabled ?? true,
	);
	const [creditLimit, setCreditLimit] = useState(String(account?.creditCard?.creditLimit ?? ""));
	const [cardNetwork, setCardNetwork] = useState<"" | CardNetwork>(
		asCardNetwork(account?.creditCard?.cardNetwork) ?? "",
	);
	const [lastFourDigits, setLastFourDigits] = useState(account?.creditCard?.lastFourDigits ?? "");
	const [statementDay, setStatementDay] = useState(String(account?.creditCard?.statementDay ?? 10));
	const [dueDay, setDueDay] = useState(String(account?.creditCard?.dueDay ?? 17));
	const [transitionOverride, setTransitionOverride] = useState<CardCalendarPeriod | null>(null);
	const calendarChanged =
		!!account?.creditCard &&
		(Number(statementDay) !== account.creditCard.statementDay ||
			Number(dueDay) !== account.creditCard.dueDay);
	const offeredTypes = offeredAccountTypes(institution);
	const creatableTypes = types.filter(
		item => item.value !== "CREDIT_CARD" && offeredTypes.includes(item.value),
	);
	const rules = resolveInstitutionCardRules(institution);
	const calendarTransition =
		calendarChanged && account?.creditCard
			? {
					...previewCalendarTransition(
						normalizeCardCalendar(account.creditCard),
						{
							dueDay: Number(dueDay),
							statementDay: Number(statementDay),
							workingDueDate: rules.workingDueDate,
						},
						transitionOverride?.effectiveDate ?? currentDateKey(),
						transitionOverride?.transitionMode ?? rules.transitionMode ?? "NEXT_CYCLE",
						transitionOverride?.installmentMode ?? rules.installmentMode ?? "PER_MONTH",
					),
					...transitionOverride,
					dueDay: Number(dueDay),
					statementDay: Number(statementDay),
				}
			: undefined;

	const [yieldEnabled, setYieldEnabled] = useState(
		Boolean(account?.yieldFixedRate || (!isGuestMode && account?.yieldReferenceType)),
	);
	const [yieldFixedRate, setYieldFixedRate] = useDebouncedInput(
		String(account?.yieldFixedRate ?? ""),
		() => undefined,
	);
	const [yieldReferenceType, setYieldReferenceType] = useState<"" | "CDI" | "SELIC" | "IPCA" | "TR">(
		isGuestMode ? "" : (account?.yieldReferenceType ?? ""),
	);
	const [yieldReferencePercentage, setYieldReferencePercentage] = useDebouncedInput(
		String(account?.yieldReferencePercentage ?? 100),
		() => undefined,
	);
	const [yieldTaxIds, setYieldTaxIds] = useState<string[]>(account?.yieldTaxIds ?? []);
	const [yieldTaxModes, setYieldTaxModes] = useState<Record<string, "DAILY" | "ON_REDEMPTION">>(
		resolveTaxModes(account, [
			...(account?.yieldTaxIds ?? []),
			...(account?.yieldTaxRate ? ["fixed"] : []),
		]),
	);
	const [yieldTaxRate, setYieldTaxRate] = useDebouncedInput(
		String(account?.yieldTaxRate ?? ""),
		() => undefined,
	);
	const [yieldPeriod, setYieldPeriod] = useState<"MONTHLY" | "YEARLY">(account?.yieldPeriod ?? "MONTHLY");
	const [isRecalculateCurrentDayYieldDialogOpen, setIsRecalculateCurrentDayYieldDialogOpen] =
		useState(false);
	const [rewardsKind, setRewardsKind] = useState(account?.rewardsAccount?.kind ?? "POINTS");
	const [initialRewardsBalance, setInitialRewardsBalance] = useDebouncedInput(
		String(account?.rewardsAccount?.initialBalance ?? ""),
		() => undefined,
	);
	const [conversionEnabled, setConversionEnabled] = useState(
		Boolean(account?.rewardsAccount?.conversionPoints && account.rewardsAccount.conversionAmount),
	);
	const [conversionPoints, setConversionPoints] = useDebouncedInput(
		String(account?.rewardsAccount?.conversionPoints ?? ""),
		() => undefined,
	);
	const [conversionAmount, setConversionAmount] = useDebouncedInput(
		String(account?.rewardsAccount?.conversionAmount ?? ""),
		() => undefined,
	);

	const reset = () => {
		setCurrency(initialCurrency());
		setValidationError(null);
		setCountry(account?.countryCode ?? undefined);
		setInstitutionId(initialInstitution());
		setInstitutionAlias(account?.institutionAlias ?? null);
		setBranchCode(account?.branchCode ?? "");
		setAccountNumber(account?.accountNumber ?? "");
		setName(account?.name ?? "");
		nickname.reset();
		setType(account?.type ?? (cardOnly ? "CREDIT_CARD" : (defaultType ?? "CHECKING")));
		setCreditLimit(String(account?.creditCard?.creditLimit ?? ""));
		setCardNetwork(asCardNetwork(account?.creditCard?.cardNetwork) ?? "");
		setLastFourDigits(account?.creditCard?.lastFourDigits ?? "");
		setStatementDay(String(account?.creditCard?.statementDay ?? 10));
		setDueDay(String(account?.creditCard?.dueDay ?? 17));
		setTransitionOverride(null);
		setOwnerId("");
		setPaymentAccountId(account?.creditCard?.paymentAccountId ?? null);
		setPaymentSuggestionsEnabled(account?.creditCard?.paymentSuggestionsEnabled ?? true);
		setYieldEnabled(Boolean(account?.yieldFixedRate || (!isGuestMode && account?.yieldReferenceType)));
		setYieldFixedRate(String(account?.yieldFixedRate ?? ""));
		setYieldReferenceType(isGuestMode ? "" : (account?.yieldReferenceType ?? ""));
		setYieldReferencePercentage(String(account?.yieldReferencePercentage ?? 100));
		setYieldTaxIds(account?.yieldTaxIds ?? []);
		setYieldTaxModes(
			resolveTaxModes(account, [
				...(account?.yieldTaxIds ?? []),
				...(account?.yieldTaxRate ? ["fixed"] : []),
			]),
		);
		setYieldTaxRate(String(account?.yieldTaxRate ?? ""));
		setYieldPeriod(account?.yieldPeriod ?? "MONTHLY");
		setIsRecalculateCurrentDayYieldDialogOpen(false);
		setRewardsKind(account?.rewardsAccount?.kind ?? "POINTS");
		setInitialRewardsBalance(String(account?.rewardsAccount?.initialBalance ?? ""));
		setConversionEnabled(
			Boolean(account?.rewardsAccount?.conversionPoints && account.rewardsAccount.conversionAmount),
		);
		setConversionPoints(String(account?.rewardsAccount?.conversionPoints ?? ""));
		setConversionAmount(String(account?.rewardsAccount?.conversionAmount ?? ""));
	};
	useDialogCloseReset(open, reset);
	const handleOpenChange = (nextOpen: boolean) => {
		if (nextOpen) setCurrency(initialCurrency());
		setCountry(account?.countryCode ?? undefined);
		setInternalOpen(nextOpen);
		onOpenChange?.(nextOpen);
	};
	const yieldConfigurationChanged = () => {
		if (!account || !earnsYield) return false;
		return (
			(yieldEnabled && yieldFixedRate ? Number(yieldFixedRate) : null) !==
				(account.yieldFixedRate ?? null) ||
			(yieldEnabled && yieldFixedRate ? yieldPeriod : null) !== (account.yieldPeriod ?? null) ||
			(yieldEnabled && yieldReferenceType ? Number(yieldReferencePercentage) : null) !==
				(account.yieldReferencePercentage ?? null) ||
			(yieldEnabled && yieldReferenceType ? yieldReferenceType : null) !==
				(account.yieldReferenceType ?? null) ||
			(yieldEnabled && yieldTaxRate !== "" ? Number(yieldTaxRate) : null) !==
				(account.yieldTaxRate ?? null) ||
			JSON.stringify(yieldEnabled ? yieldTaxIds : []) !== JSON.stringify(account.yieldTaxIds ?? []) ||
			JSON.stringify(
				yieldEnabled
					? pickTaxModes(yieldTaxModes, [...yieldTaxIds, ...(yieldTaxRate !== "" ? ["fixed"] : [])])
					: {},
			) !==
				JSON.stringify(
					resolveTaxModes(account, [
						...(account.yieldTaxIds ?? []),
						...(account.yieldTaxRate ? ["fixed"] : []),
					]),
				)
		);
	};
	const currency = selectedCurrency || countryFiatCurrency || userCurrency;
	const validate = () => {
		let error: string | null = null;
		if (!institution) error = "Selecione a instituição.";
		if (institution && !offeredTypes.includes(type))
			error = "A instituição não oferece esse tipo de conta.";
		if (!isCrypto && (!currency || isCryptoAsset(currency))) error = "Selecione uma moeda fiduciária.";
		if (type === "CREDIT_CARD" && lastFourDigits && !/^[0-9]{4}$/.test(lastFourDigits))
			error = "Informe os 4 últimos dígitos do cartão.";
		setValidationError(error);
		return !error;
	};
	const save = async (recalculateCurrentDay: boolean) => {
		if (!validate()) return;
		try {
			if (calendarTransition) assertCalendarPeriod(calendarTransition);
			const data = {
				accountNumber: bankAccount ? accountNumber.trim() || null : null,
				branchCode: bankAccount ? branchCode.trim() || null : null,
				countryCode: isCrypto ? undefined : countryCode,
				creditCard:
					type === "CREDIT_CARD"
						? {
								calendarTransition,
								cardNetwork: cardNetwork || null,
								creditLimit: Number(creditLimit),
								dueDay: Number(dueDay),
								lastFourDigits: lastFourDigits || null,
								paymentAccountId,
								paymentSuggestionsEnabled,
								statementDay: Number(statementDay),
								workingDueDate: false,
							}
						: undefined,
				institutionAlias,
				institutionId,
				name: name.trim() || null,
				...(!account && ownerId ? { ownerId } : {}),
				rewardsAccount:
					type === "REWARDS"
						? {
								conversionAmount:
									rewardsKind === "POINTS" && conversionEnabled
										? Number(conversionAmount)
										: account
											? null
											: undefined,
								conversionPoints:
									rewardsKind === "POINTS" && conversionEnabled
										? Number(conversionPoints)
										: account
											? null
											: undefined,
								initialBalance:
									rewardsKind === "POINTS" ? Number(initialRewardsBalance || 0) : 0,
								kind: rewardsKind,
							}
						: undefined,
				type,
				yieldCurrency: isCrypto ? undefined : currency,
				...(account && { recalculateCurrentDay }),
				yieldFixedRate:
					earnsYield && yieldEnabled && yieldFixedRate
						? Number(yieldFixedRate)
						: account
							? null
							: undefined,
				yieldPeriod:
					earnsYield && yieldEnabled && yieldFixedRate ? yieldPeriod : account ? null : undefined,
				yieldReferencePercentage:
					earnsYield && !isGuestMode && yieldEnabled && yieldReferenceType
						? Number(yieldReferencePercentage)
						: account
							? null
							: undefined,
				yieldReferenceType:
					earnsYield && !isGuestMode && yieldEnabled && yieldReferenceType
						? yieldReferenceType
						: account
							? null
							: undefined,
				yieldTaxIds: earnsYield && yieldEnabled ? yieldTaxIds : account ? null : undefined,
				yieldTaxModes:
					earnsYield && yieldEnabled
						? pickTaxModes(yieldTaxModes, [
								...yieldTaxIds,
								...(yieldTaxRate !== "" ? ["fixed"] : []),
							])
						: account
							? null
							: undefined,
				yieldTaxRate:
					earnsYield && yieldEnabled && yieldTaxRate !== ""
						? Number(yieldTaxRate)
						: account
							? null
							: undefined,
			};
			const operation =
				account && onUpdate
					? (() => {
							const { type: _, ...updateData } = data;
							return onUpdate(account.id, updateData);
						})()
					: onCreate(data as Draft);
			runDialogSave(
				Promise.all([operation, nickname.persist()]),
				() => handleOpenChange(false),
				"Salvando conta…",
			);
		} catch {
			return;
		}
	};
	const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!validate()) return;
		if (yieldConfigurationChanged()) {
			setIsRecalculateCurrentDayYieldDialogOpen(true);
			return;
		}
		void save(false);
	};

	return (
		<Dialog modal onOpenChange={handleOpenChange} open={open}>
			{showTrigger && (
				<Tooltip>
					<TooltipTrigger asChild>
						<DialogTrigger asChild>
							<Button
								aria-label={account ? `Editar ${account.name ?? "conta"}` : "Adicionar conta"}
								className={cn(
									contextual ? "cursor-pointer" : "h-11 cursor-pointer",
									triggerClassName,
								)}
								size={iconOnly ? "icon-sm" : contextual ? "sm" : "default"}
								variant={contextual ? "outline" : "default"}
							>
								{account ? <LuPencil /> : <LuPlus />}
								{!iconOnly &&
									` ${account ? "Editar" : contextual ? "Adicionar conta" : "Nova conta"}`}
							</Button>
						</DialogTrigger>
					</TooltipTrigger>
					{iconOnly && (
						<TooltipContent>{account ? "Editar conta" : "Adicionar conta"}</TooltipContent>
					)}
				</Tooltip>
			)}
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>
						{account
							? cardOnly
								? "Editar cartão"
								: "Editar conta"
							: cardOnly
								? "Cadastrar cartão"
								: "Cadastrar conta"}
					</DialogTitle>
					<DialogDescription>
						{account
							? "Atualize os dados desta conta."
							: cardOnly
								? "Configure os dados do cartão de crédito."
								: "Inclua conta bancária, dinheiro, investimento, cripto ou recompensas."}
					</DialogDescription>
				</DialogHeader>
				<form className="flex min-h-0 min-w-0 flex-1 flex-col gap-5" onSubmit={handleSubmit}>
					<DialogBody>
						{!account && (
							<CreateForField
								detail={{ accountType: type, institutionId }}
								kind="FINANCIAL_ACCOUNT"
								onValueChange={value => {
									setOwnerId(value);
									setPaymentAccountId(null);
								}}
								value={ownerId}
							/>
						)}
						<div className={cardOnly ? "grid gap-5" : "grid gap-5 sm:grid-cols-2"}>
							<CustomSelect
								error={
									catalog.isError
										? "Não foi possível carregar as instituições. Tente novamente."
										: undefined
								}
								isLoading={catalog.isPending}
								label="Instituição"
								onRetry={() => void catalog.refetch()}
								onValueChange={value => {
									const choice = parseInstitutionChoice(value);
									setInstitutionId(choice.institutionId);
									setInstitutionAlias(choice.alias);
									setCountry(undefined);
									const nextOffered = offeredAccountTypes(
										institutions.find(item => item.id === choice.institutionId),
									);
									if (!account && !cardOnly && !nextOffered.includes(type)) {
										const fallback = types.find(
											item =>
												item.value !== "CREDIT_CARD" &&
												nextOffered.includes(item.value),
										);
										if (fallback) setType(fallback.value);
									}
								}}
								options={institutionChoiceOptions(
									cardOnly
										? institutions.filter(
												item =>
													item.id === institutionId ||
													offeredAccountTypes(item).includes("CREDIT_CARD"),
											)
										: institutions,
								)}
								placeholder="Selecione uma instituição"
								required
								searchable
								value={institutionChoiceValue({ alias: institutionAlias, institutionId })}
							/>
							{!cardOnly &&
								(account ? (
									<CustomSelect
										disabled
										label="Tipo"
										onValueChange={() => undefined}
										options={types}
										placeholder="Selecione o tipo"
										value={type}
									/>
								) : (
									<CustomSelect
										label="Tipo"
										onValueChange={value => setType(value as FinancialAccount["type"])}
										options={creatableTypes}
										placeholder="Selecione o tipo"
										required
										value={type}
									/>
								))}
						</div>
						{!isCrypto && (
							<div className="grid gap-5 sm:grid-cols-2">
								<CustomSelect
									disabled={!institution}
									label="País"
									onValueChange={value => {
										setCountry(value);
									}}
									options={availableCountries.map(value => ({
										label: countryNames.of(value) ?? value,
										value,
									}))}
									placeholder="Selecione um país"
									searchable
									value={countryCode}
								/>
								<CurrencySelect
									currencies={supportedCurrencies.filter(code => !isCryptoAsset(code))}
									disabled={!institution}
									label={type === "CREDIT_CARD" ? "Moeda" : "Moeda padrão"}
									onValueChange={setCurrency}
									placeholder={currencyLabel(userCurrency)}
									required={false}
									value={currency}
								/>
							</div>
						)}

						<FormField
							autoComplete="off"
							id="account-name"
							label="Nome"
							name="account-name"
							onChange={event => setName(event.currentTarget.value)}
							placeholder={cardOnly ? "Ex: Cartão Gold" : "Ex: Conta principal"}
							type="text"
							value={name}
						/>
						{nickname.applicable && (
							<AccountNicknameField onChange={nickname.setValue} value={nickname.value} />
						)}
						{earnsYield && (
							<AccountYieldFields
								allowReference={!isGuestMode}
								enabled={yieldEnabled}
								fixedRate={yieldFixedRate}
								onEnabledChange={setYieldEnabled}
								onFixedRateChange={setYieldFixedRate}
								onPeriodChange={setYieldPeriod}
								onReferencePercentageChange={setYieldReferencePercentage}
								onReferenceTypeChange={setYieldReferenceType}
								onTaxIdsChange={setYieldTaxIds}
								onTaxModesChange={setYieldTaxModes}
								onTaxRateChange={setYieldTaxRate}
								period={yieldPeriod}
								referencePercentage={yieldReferencePercentage}
								referenceType={yieldReferenceType}
								taxIds={yieldTaxIds}
								taxModes={yieldTaxModes}
								taxRate={yieldTaxRate}
							/>
						)}
						{type === "REWARDS" && (
							<div className="bg-muted/35 grid gap-5 rounded-2xl border p-4">
								<CustomSelect
									label="Modalidade"
									onValueChange={value => {
										setRewardsKind(value as "CASHBACK" | "POINTS");
										if (value === "CASHBACK") setConversionEnabled(false);
									}}
									options={[
										{ label: "Pontos", value: "POINTS" },
										{ label: "Cashback em dinheiro", value: "CASHBACK" },
									]}
									placeholder="Selecione a modalidade"
									required
									value={rewardsKind}
								/>
								{rewardsKind === "POINTS" && (
									<NumericField
										decimalScale={4}
										id="rewards-initial-balance"
										label="Saldo inicial em pontos"
										onValueChange={setInitialRewardsBalance}
										placeholder="10.000"
										value={initialRewardsBalance}
									/>
								)}
								{rewardsKind === "POINTS" && (
									<>
										<CheckboxField
											align="start"
											checkboxProps={{
												checked: conversionEnabled,
												id: "conversion-enabled",
												onCheckedChange: checked =>
													setConversionEnabled(checked === true),
											}}
										>
											<span>
												<strong className="block">
													Informar equivalente monetário em {currency}
												</strong>
												<span className="text-muted-foreground">
													Saldo continua guardado e exibido em pontos.
												</span>
											</span>
										</CheckboxField>
										{conversionEnabled && (
											<div className="grid gap-4 sm:grid-cols-2">
												<NumericField
													decimalScale={4}
													id="conversion-points"
													label="Pontos"
													onValueChange={setConversionPoints}
													placeholder="1.000"
													required
													value={conversionPoints}
												/>
												<MoneyField
													currencyCode={currency}
													id="conversion-amount"
													label="Equivalem a"
													onValueChange={setConversionAmount}
													required
													value={conversionAmount}
												/>
											</div>
										)}
									</>
								)}
							</div>
						)}
						{bankAccount && (
							<BankIdentityFields
								accountNumber={accountNumber}
								branchCode={branchCode}
								onAccountNumberChange={setAccountNumber}
								onBranchCodeChange={setBranchCode}
							/>
						)}
						{type === "CREDIT_CARD" && (
							<CardIdentityFields
								lastFourDigits={lastFourDigits}
								network={cardNetwork}
								onLastFourDigitsChange={setLastFourDigits}
								onNetworkChange={setCardNetwork}
							/>
						)}
						{type === "CREDIT_CARD" && (
							<FormSection collapsible={false} title="Limite e fatura">
								<MoneyField
									currencyCode={currency}
									id="credit-limit"
									label="Limite"
									onValueChange={setCreditLimit}
									required
									value={creditLimit}
								/>
								<div className="grid gap-4 sm:grid-cols-2">
									<CustomSelect
										label="Fechamento"
										onValueChange={setStatementDay}
										options={days}
										placeholder="Dia da fatura"
										required
										sortOptions={false}
										value={statementDay}
									/>
									<CustomSelect
										label="Vencimento"
										onValueChange={setDueDay}
										options={days}
										placeholder="Dia do vencimento"
										required
										sortOptions={false}
										value={dueDay}
									/>
								</div>
								{calendarTransition && (
									<CardCalendarTransitionFields
										onChange={value =>
											setTransitionOverride(
												value.effectiveDate !== calendarTransition.effectiveDate ||
													value.transitionMode !== calendarTransition.transitionMode
													? {
															...previewCalendarTransition(
																normalizeCardCalendar(account!.creditCard!),
																value,
																value.effectiveDate,
																value.transitionMode,
																value.installmentMode,
															),
														}
													: value,
											)
										}
										value={calendarTransition}
									/>
								)}
							</FormSection>
						)}
						{type === "CREDIT_CARD" && (
							<CardPayerFields
								enabled={paymentSuggestionsEnabled}
								onEnabledChange={setPaymentSuggestionsEnabled}
								onPayerChange={setPaymentAccountId}
								ownerId={account ? undefined : ownerId}
								payer={paymentAccountId}
							/>
						)}
					</DialogBody>
					{validationError && (
						<p className="text-destructive px-1 text-sm" role="alert">
							{validationError}
						</p>
					)}
					<DialogFooter>
						{account && manage && (manage.onHide || manage.onDelete) && (
							<div className="flex gap-2 sm:mr-auto">
								{manage.onDelete && (
									<ConfirmActionButton
										confirmation={manage.deleteConfirmation}
										onConfirm={manage.onDelete}
										type="button"
										variant="destructive"
									>
										<LuTrash2 /> Excluir conta
									</ConfirmActionButton>
								)}
								{manage.onHide && (
									<Button
										className="cursor-pointer"
										onClick={manage.onHide}
										type="button"
										variant="outline"
									>
										{manage.hidden ? <LuEye /> : <LuEyeOff />}
										{manage.hidden ? "Mostrar conta" : "Esconder conta"}
									</Button>
								)}
							</div>
						)}
						<Button
							className="cursor-pointer"
							onClick={() => handleOpenChange(false)}
							type="button"
							variant="outline"
						>
							Descartar
						</Button>
						<Button
							className="cursor-pointer disabled:cursor-not-allowed"
							disabled={
								pending ||
								(!isCrypto && !currency) ||
								!institution ||
								(type === "CREDIT_CARD" && !creditLimit) ||
								(earnsYield && yieldEnabled && !yieldFixedRate && !yieldReferenceType) ||
								(earnsYield &&
									yieldEnabled &&
									yieldReferenceType &&
									!yieldReferencePercentage) ||
								(type === "REWARDS" &&
									conversionEnabled &&
									(!conversionPoints || !conversionAmount))
							}
							type="submit"
						>
							{pending ? <CatSpinner size={20} /> : null}
							{pending ? "Salvando…" : "Salvar"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
			<RecalculateCurrentDayYieldDialog
				onOpenChange={setIsRecalculateCurrentDayYieldDialogOpen}
				onRecalculate={() => {
					setIsRecalculateCurrentDayYieldDialogOpen(false);
					void save(true);
				}}
				onSkip={() => {
					setIsRecalculateCurrentDayYieldDialogOpen(false);
					void save(false);
				}}
				open={isRecalculateCurrentDayYieldDialogOpen}
			/>
		</Dialog>
	);
}
