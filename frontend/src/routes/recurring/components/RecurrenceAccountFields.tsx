import { useQuery } from "@tanstack/react-query";
import { rowsOwnedBy, sameOwnerRows, useOwnerLabel, writableRows } from "@/components/sharing";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { primaryCurrency } from "@/lib/account-assets";
import type { FinancialAccount } from "@/lib/api";
import { dataService } from "@/lib/dataService";
import { getFinancialAccountOptionLabel } from "@/lib/financial-account";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";
import type { UnifiedRecurringDraft } from "./unified-types";
export function RecurrenceAccountFields({
	accounts,
	draft,
	set,
	disabled = false,
	ownerId,
}: {
	accounts: FinancialAccount[];
	draft: UnifiedRecurringDraft;
	disabled?: boolean;
	/** Owner of a recurrence being created (`""` for the user); narrows every picker to that owner. */
	ownerId?: string;
	set: <K extends keyof UnifiedRecurringDraft>(key: K, value: UnifiedRecurringDraft[K]) => void;
}) {
	const ownerLabel = useOwnerLabel();
	const ownedRows = <T extends object>(rows: readonly T[]) =>
		ownerId === undefined ? writableRows(rows) : rowsOwnedBy(rows, ownerId);
	const balanceAccounts = ownedRows(accounts).filter(account =>
		["CHECKING", "SAVINGS", "CASH"].includes(account.type),
	);
	const toOption = (account: FinancialAccount) => ({
		label: ownerLabel(getFinancialAccountOptionLabel(account), account),
		value: account.id,
	});
	// Items of different owners cannot be combined in one recurrence.
	const originAccount = accounts.find(account => account.id === draft.originFinancialAccountId);
	const destinationAccount = accounts.find(account => account.id === draft.destinationFinancialAccountId);
	const originOptions = sameOwnerRows(
		balanceAccounts,
		draft.movement === "TRANSFER" ? destinationAccount : undefined,
	).map(toOption);
	const destinationOptions = sameOwnerRows(
		balanceAccounts,
		draft.movement === "TRANSFER" ? originAccount : undefined,
	).map(toOption);
	const identity = useCacheIdentity();
	const needsCard = ["CARD_PURCHASE", "CARD_PAYMENT"].includes(draft.movement);
	const cards = useQuery({
		enabled: identity !== null && needsCard,
		queryFn: () => dataService.creditCards.getAll(),
		queryKey: queryKeys.creditCards.list(identity!),
	});
	const currentCardAccount = draft.creditCardId
		? accounts.find(account => account.creditCard?.id === draft.creditCardId)
		: undefined;
	const currentCardOption = currentCardAccount
		? [
				{
					label: ownerLabel(getFinancialAccountOptionLabel(currentCardAccount), currentCardAccount),
					value: draft.creditCardId,
				},
			]
		: [];
	const cardOptions = sameOwnerRows(
		ownedRows(cards.data ?? []),
		draft.movement === "CARD_PAYMENT" ? originAccount : undefined,
	).map(card => ({
		label: ownerLabel(
			accounts.find(account => account.id === card.financialAccountId)
				? getFinancialAccountOptionLabel(
						accounts.find(account => account.id === card.financialAccountId)!,
					)
				: (card.accountName ?? "Cartão"),
			card,
		),
		value: card.id,
	}));

	return (
		<div
			className={`grid items-start gap-4 [&>*]:min-w-0 ${["TRANSFER", "CARD_PAYMENT"].includes(draft.movement) ? "grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))]" : "grid-cols-1"}`}
		>
			{["EXPENSE", "TRANSFER", "CARD_PAYMENT"].includes(draft.movement) && (
				<div className="grid gap-2">
					<CustomSelect
						disabled={disabled}
						label="Conta de saída"
						onValueChange={value => {
							set("originFinancialAccountId", value);
							if (!draft.currencyExplicit && !draft.amount)
								set(
									"currency",
									primaryCurrency(accounts.find(account => account.id === value)) ?? "BRL",
								);
						}}
						options={originOptions}
						placeholder="Selecione conta de saída"
						required
						searchable
						value={draft.originFinancialAccountId}
					/>
				</div>
			)}
			{["INCOME", "TRANSFER"].includes(draft.movement) && (
				<div className="grid gap-2">
					<CustomSelect
						disabled={disabled}
						label="Conta de entrada"
						onValueChange={value => {
							set("destinationFinancialAccountId", value);
							if (!draft.currencyExplicit && !draft.amount && draft.movement === "INCOME")
								set(
									"currency",
									primaryCurrency(accounts.find(account => account.id === value)) ?? "BRL",
								);
						}}
						options={destinationOptions.filter(
							option =>
								draft.movement !== "TRANSFER" ||
								option.value !== draft.originFinancialAccountId,
						)}
						placeholder="Selecione conta de entrada"
						required
						searchable
						value={draft.destinationFinancialAccountId}
					/>
				</div>
			)}
			{needsCard && (
				<div className="grid gap-2">
					{cards.isError ? (
						<p role="alert">Não foi possível carregar cartões.</p>
					) : (
						<CustomSelect
							disabled={disabled || cards.isPending}
							label="Cartão"
							onValueChange={value => {
								set("creditCardId", value);
								if (
									!draft.currencyExplicit &&
									!draft.amount &&
									draft.movement === "CARD_PURCHASE"
								)
									set(
										"currency",
										cards.data?.find(card => card.id === value)?.currency ?? "BRL",
									);
							}}
							options={cards.isPending ? currentCardOption : cardOptions}
							placeholder="Selecione cartão"
							required
							searchable
							value={draft.creditCardId}
						/>
					)}
				</div>
			)}
		</div>
	);
}
