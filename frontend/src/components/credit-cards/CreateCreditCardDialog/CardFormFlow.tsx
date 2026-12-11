import { useMutation, useQuery } from "@tanstack/react-query";
import type { CardNetwork } from "@zaimu/finance/card-identity";
import { countryCurrency } from "@zaimu/finance/currency-preference";
import { useState } from "react";
import { LuLightbulb, LuWallet } from "react-icons/lu";
import { canCreateFor, isReadOnly, rowsOwnedBy } from "@/components/sharing";
import { StorePicker } from "@/components/stores";
import { formatAmount } from "@/components/transactions/NewTransactionDialog/amount-format";
import { AmountBox } from "@/components/transactions/NewTransactionDialog/AmountBox";
import { cardProductLabel } from "@/components/transactions/NewTransactionDialog/card-face";
import { CurrencyMenu } from "@/components/transactions/NewTransactionDialog/CurrencyMenu";
import {
	flowHint,
	FlowLayout,
	useFlowSteps,
} from "@/components/transactions/NewTransactionDialog/FlowLayout";
import { OptionPicker, type PickerOption } from "@/components/transactions/NewTransactionDialog/OptionPicker";
import { ToggleTile } from "@/components/transactions/NewTransactionDialog/ToggleTile";
import { ACCENT } from "@/components/transactions/NewTransactionDialog/transaction-kinds";
import { useAccountOptions } from "@/components/transactions/NewTransactionDialog/use-account-options";
import { useIncomingShares } from "@/hooks/use-data-shares";
import { offeredAccountTypes } from "@/lib/account-types";
import { dataService } from "@/lib/dataService";
import {
	institutionChoiceOptions,
	institutionChoiceValue,
	parseInstitutionChoice,
} from "@/lib/financial-institution";
import { resolveInstitutionBrand } from "@/lib/institution-brand";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import { toast } from "@/lib/toast";
import { useAuthStore } from "@/stores/auth";
import { useCurrencyStore } from "@/stores/currency";
import { CardFace } from "../CardFace";
import { DEFAULT_DUE_DAY, DEFAULT_STATEMENT_DAY, nextCardDates } from "./card-form";
import {
	CountryChips,
	DayTile,
	LastFourField,
	NameField,
	NetworkGrid,
	type OwnerTile,
	OwnerTiles,
} from "./CardFormFields";

type Draft = Parameters<typeof dataService.accounts.create>[0];

const EMPTY_ART = "linear-gradient(135deg,oklch(0.42 0.12 285),oklch(0.22 0.05 285))";
const SHARE_COLORS = ["#0ea5a4", "#f59e0b", "#ec4899", "#22c55e", "#f97316"];
const PRIMARY_PAYER = "primary";

/** Steps, live preview, validation and saving of a new credit card. */
export function CardFormFlow({
	onDiscard,
	onSaved,
}: {
	onDiscard: () => void;
	onSaved: (summary: string, accountId: string) => void;
}) {
	const identity = useCacheIdentity();
	const flow = useFlowSteps();
	const hasAccess = useAuthStore(state => state.isAuthenticated || state.isGuestMode);
	const supportedCurrencies = useCurrencyStore(state => state.currencies);
	const userCurrency = useCurrencyStore(state => state.currency);
	const shares = useIncomingShares().filter(share => canCreateFor(share, "FINANCIAL_ACCOUNT"));
	const accountOptions = useAccountOptions();
	const catalog = useQuery({
		enabled: hasAccess,
		queryFn: () => dataService.financialInstitutions.getAll(),
		queryKey: ["institutions", identity],
	});
	const accountsQuery = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});

	const [choice, setChoice] = useState("");
	const [selectedCountry, setSelectedCountry] = useState<string>();
	const [selectedCurrency, setSelectedCurrency] = useState("");
	const [limit, setLimit] = useState("");
	const [statementDay, setStatementDay] = useState(DEFAULT_STATEMENT_DAY);
	const [dueDay, setDueDay] = useState(DEFAULT_DUE_DAY);
	const [network, setNetwork] = useState<CardNetwork | null>(null);
	const [lastFour, setLastFour] = useState("");
	const [name, setName] = useState("");
	const [selectedOwner, setSelectedOwner] = useState("");
	const [payer, setPayer] = useState(PRIMARY_PAYER);
	const [suggest, setSuggest] = useState(true);
	// Store-exclusive card (e.g. iFood "Peça Agora, Pague Depois"): empty for an ordinary card.
	const [restrictedStoreName, setRestrictedStoreName] = useState("");
	const [tried, setTried] = useState(false);

	const institutions = (catalog.data ?? []).filter(item =>
		offeredAccountTypes(item).includes("CREDIT_CARD"),
	);
	const { alias, institutionId } = choice
		? parseInstitutionChoice(choice)
		: { alias: null, institutionId: undefined };
	const institution = institutions.find(item => item.id === institutionId);
	const brandOf = (item: (typeof institutions)[number], label?: null | string) => {
		const brand = resolveInstitutionBrand(item.canonicalName, item.name, ...(item.aliases ?? []), label);
		return { ...brand, logoUrl: item.logoUrl || brand.logoUrl };
	};
	const brand = institution ? brandOf(institution, alias) : null;
	const countryNames = new Intl.DisplayNames(document.documentElement.lang || "pt-BR", { type: "region" });
	const countryLabel = (code: string) => countryNames.of(code) ?? code;
	const countryCodes = institution?.operatingCountryCodes ?? [];
	const countryCode =
		selectedCountry && countryCodes.includes(selectedCountry)
			? selectedCountry
			: countryCodes.length === 1
				? countryCodes[0]
				: undefined;
	const currency =
		selectedCurrency ||
		(countryCode ? countryCurrency(countryCode, supportedCurrencies) : null) ||
		userCurrency;

	const institutionOptions: PickerOption[] = institutionChoiceOptions(institutions)
		.map(option => {
			const item = institutions.find(
				candidate => candidate.id === parseInstitutionChoice(option.value).institutionId,
			)!;
			const optionBrand = brandOf(item, option.label);
			return {
				avatar: {
					color: optionBrand.color,
					initial: option.label.charAt(0).toUpperCase(),
					logoUrl: optionBrand.logoUrl,
				},
				description: (item.operatingCountryCodes ?? []).map(countryLabel).join(" · ") || undefined,
				keywords: "keywords" in option ? option.keywords : undefined,
				label: option.label,
				value: option.value,
			};
		})
		.sort((first, second) => first.label.localeCompare(second.label, "pt-BR", { sensitivity: "base" }));
	const selectedOption = institutionOptions.find(option => option.value === choice);

	const usableShare = (ownerId: string) =>
		shares.some(
			share =>
				share.ownerId === ownerId &&
				canCreateFor(share, "FINANCIAL_ACCOUNT", { accountType: "CREDIT_CARD", institutionId }),
		);
	const ownerId = selectedOwner && usableShare(selectedOwner) ? selectedOwner : "";
	const owners: OwnerTile[] = [
		{ color: ACCENT, description: "Sua conta", id: "", label: "Você" },
		...shares
			.toSorted((first, second) => first.ownerName.localeCompare(second.ownerName, "pt-BR"))
			.map((share, index) => ({
				color: SHARE_COLORS[index % SHARE_COLORS.length]!,
				description: "Compartilhado",
				disabled: !usableShare(share.ownerId),
				id: share.ownerId,
				label: share.ownerName,
			})),
	];
	const payerOptions: PickerOption[] = [
		{
			avatar: { icon: LuWallet },
			description: "Conta principal do titular",
			label: "Usar conta padrão para faturas",
			special: true,
			value: PRIMARY_PAYER,
		},
		...rowsOwnedBy(accountsQuery.data ?? [], ownerId)
			.filter(account => !["CREDIT_CARD", "REWARDS"].includes(account.type) && !isReadOnly(account))
			.map(accountOptions.account),
	];
	const payerId = payerOptions.some(option => option.value === payer) ? payer : PRIMARY_PAYER;

	const total = Number(limit || 0);
	const lastFourInvalid = lastFour.length > 0 && lastFour.length < 4;
	const canSave = Boolean(institution) && total > 0 && Boolean(currency) && !lastFourInvalid;
	const missing = [
		!institution && "instituição",
		!(total > 0) && "limite",
		lastFourInvalid && "final do cartão",
	].filter((item): item is string => Boolean(item));
	const steps = [
		{ done: Boolean(institution) && total > 0 && Boolean(currency), label: "Cartão", required: true },
		{
			done: Boolean(network || lastFour || name.trim()) && !lastFourInvalid,
			label: "Identidade",
			required: false,
		},
		{ done: payerId !== PRIMARY_PAYER || Boolean(ownerId), label: "Pagamento", required: false },
	];
	const bank = brand?.label || selectedOption?.label || "Instituição";
	const product = cardProductLabel({ bank, currency, name, userCurrency });
	const dates = nextCardDates(statementDay, dueDay);

	const create = useMutation({
		meta: { cacheOperations: ["creditCard"] },
		mutationFn: (data: Draft) => dataService.accounts.create(data),
		onError: (error, variables) => {
			toast.error(error.message || "Não foi possível cadastrar o cartão.", {
				action: { label: "Tentar novamente", onClick: () => create.mutate(variables) },
			});
		},
		onSuccess: account => onSaved(`${bank} · Limite ${formatAmount(limit, currency)}`, account.id),
	});

	const submit = async () => {
		if (create.isPending) return;
		if (!canSave || !institution) {
			setTried(true);
			flow.go(!institution || !(total > 0) ? 1 : 2);
			return;
		}
		let restrictedStoreId: string | undefined;
		if (restrictedStoreName.trim()) {
			try {
				restrictedStoreId = (await dataService.stores.create(restrictedStoreName)).id;
			} catch (error) {
				toast.error(error instanceof Error ? error.message : "Não foi possível cadastrar a loja.");
				return;
			}
		}
		create.mutate({
			countryCode,
			creditCard: {
				...(restrictedStoreId ? { restrictedStoreId } : {}),
				cardNetwork: network,
				creditLimit: total,
				dueDay,
				lastFourDigits: lastFour || null,
				paymentAccountId: payerId === PRIMARY_PAYER ? null : payerId,
				paymentSuggestionsEnabled: suggest,
				statementDay,
				workingDueDate: false,
			},
			institutionAlias: alias,
			institutionId: institution.id,
			name: name.trim() || null,
			...(ownerId ? { ownerId } : {}),
			type: "CREDIT_CARD",
			yieldCurrency: currency,
		} as Draft);
	};

	return (
		<FlowLayout
			canSave={canSave}
			flow={flow}
			hint={flowHint(missing, flow.step, steps.length)}
			nextLabels={["Identidade", "Pagamento"]}
			onDiscard={onDiscard}
			onSubmit={submit}
			pending={create.isPending}
			saveLabel="Salvar cartão"
			steps={steps}
		>
			<div className="flex justify-center">
				<CardFace
					amount={total > 0 ? formatAmount(limit, currency) : "—"}
					amountLabel="Limite"
					art={brand?.cardArt ?? EMPTY_ART}
					bank={bank}
					className="aspect-[1.586] w-full max-w-[300px] sm:max-w-[320px]"
					digits={lastFour}
					network={network}
					product={product}
					size="lg"
					style={{
						boxShadow: "inset 0 1px 0 rgba(255,255,255,.2),0 18px 36px -16px rgba(0,0,0,.9)",
					}}
				/>
			</div>
			{flow.step === 1 ? (
				<>
					<OptionPicker
						error={tried && !institution ? "Selecione a instituição" : null}
						id="card-institution"
						label="Instituição"
						loadError={catalog.isError}
						loading={catalog.isPending}
						onRetry={() => void catalog.refetch()}
						onValueChange={value => {
							setChoice(value);
							setSelectedCountry(undefined);
							setSelectedCurrency("");
						}}
						options={institutionOptions}
						placeholder="Selecione uma instituição"
						required
						searchable
						value={institutionChoiceValue({ alias, institutionId }) ?? ""}
					/>
					<AmountBox
						assetCode={currency}
						currency={
							<CurrencyMenu
								allowCrypto={false}
								assetKind="fiat"
								label="Moeda"
								onValueChange={setSelectedCurrency}
								value={currency}
							/>
						}
						error={tried && !(total > 0) ? "Informe o limite" : null}
						id="credit-limit"
						label="Limite"
						onValueChange={setLimit}
						value={limit}
					/>
					<div className="grid grid-cols-2 gap-2.5">
						<DayTile
							day={statementDay}
							label="Fechamento"
							next={dates.close}
							onDayChange={setStatementDay}
						/>
						<DayTile day={dueDay} label="Vencimento" next={dates.due} onDayChange={setDueDay} />
					</div>
				</>
			) : flow.step === 2 ? (
				<>
					<NetworkGrid onValueChange={setNetwork} value={network} />
					<LastFourField
						error={tried && lastFourInvalid ? "Informe os 4 últimos dígitos" : null}
						onValueChange={setLastFour}
						value={lastFour}
					/>
					<NameField onValueChange={setName} value={name} />
					<CountryChips
						countries={countryCodes.map(code => ({
							code,
							currency: countryCurrency(code, supportedCurrencies),
							label: countryLabel(code),
						}))}
						hasInstitution={Boolean(institution)}
						onValueChange={code => {
							setSelectedCountry(code);
							setSelectedCurrency("");
						}}
						value={countryCode}
					/>
				</>
			) : (
				<>
					{owners.length > 1 ? (
						<OwnerTiles
							onValueChange={value => {
								setSelectedOwner(value);
								setPayer(PRIMARY_PAYER);
							}}
							owners={owners}
							value={ownerId}
						/>
					) : null}
					<OptionPicker
						id="card-payer"
						label="Conta pagadora"
						loadError={accountsQuery.isError}
						loading={accountsQuery.isPending}
						onRetry={() => void accountsQuery.refetch()}
						onValueChange={setPayer}
						options={payerOptions}
						placeholder="Usar conta padrão para faturas"
						searchable={payerOptions.length > 6}
						value={payerId}
					/>
					<ToggleTile
						checked={suggest}
						color="#fbbf24"
						description="Sugestões exigem revisão. Nenhum pagamento automático."
						icon={LuLightbulb}
						label="Sugerir pagamento de faturas fechadas"
						onCheckedChange={setSuggest}
					/>
					<div className="space-y-1">
						<StorePicker
							appearance="flow"
							onValueChange={setRestrictedStoreName}
							value={restrictedStoreName}
						/>
						<p className="text-muted-foreground text-xs">
							Opcional. Para cartões que só valem em uma loja, como o Peça Agora, Pague Depois.
							Compras lançadas nele usam essa loja.
						</p>
					</div>
				</>
			)}
		</FlowLayout>
	);
}
