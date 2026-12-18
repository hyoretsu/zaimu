import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { LuListChecks, LuPause, LuPlay, LuSave, LuUnplug } from "react-icons/lu";
import { useAccountOptionLabel } from "@/components/sharing";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { primaryCurrency } from "@/lib/account-assets";
import { bankSyncApi, type FinancialAccount } from "@/lib/api";
import { invalidateCacheOperation, useCacheIdentity } from "@/lib/query-cache";
import { sortByLabel } from "@/lib/sort-by-label";
import { showToast } from "@/stores";
import { createLocalDestination } from "./create-local-destination";
import { RemoteTransactions } from "./RemoteTransactions";
import type { BankSyncConnectionSummary } from "./types";
const CREATE_DESTINATION = "create";
export function AccountBindingRow({
	account,
	boundDestinations,
	connection,
	destinations,
	errors,
	onSaved,
}: {
	account: BankSyncConnectionSummary["remoteAccounts"][number];
	/** Local accounts/cards already synced by some remote account. */
	boundDestinations: Set<string | null>;
	connection: BankSyncConnectionSummary;
	destinations: FinancialAccount[];
	/** Messages of the last search that failed for this account. */
	errors: string[];
	onSaved: () => Promise<void>;
}) {
	const accountLabel = useAccountOptionLabel();
	const identity = useCacheIdentity();
	const queryClient = useQueryClient();
	const binding = connection.bindings.find(b => b.remoteAccountId === account.id);
	const [destination, setDestination] = useState(
		binding?.creditCardId ?? binding?.financialAccountId ?? "none",
	);
	const [pending, setPending] = useState(false);
	const [showTransactions, setShowTransactions] = useState(false);
	const card = account.kind === "CREDIT";
	const investment = account.kind === "INVESTMENT";
	const options = sortByLabel(
		destinations
			.filter(a =>
				card
					? a.type === "CREDIT_CARD" && a.creditCard?.currency === account.currencyCode
					: (investment ? ["SAVINGS"] : ["CHECKING", "SAVINGS", "CASH"]).includes(a.type) &&
						(primaryCurrency(a) === account.currencyCode ||
							a.assets?.some(asset => asset.assetCode === account.currencyCode)),
			)
			.map(a => ({ label: accountLabel(a), value: card ? a.creditCard!.id : a.id }))
			.filter(
				option =>
					option.value === (binding?.creditCardId ?? binding?.financialAccountId) ||
					!boundDestinations.has(option.value),
			),
		option => option.label,
	);
	const supported =
		["BANK", "CREDIT", "INVESTMENT"].includes(account.kind) && account.currencyCode === "BRL";
	const save = async (requested: string, paused = false) => {
		setPending(true);
		try {
			let target = requested;
			if (target === CREATE_DESTINATION) {
				target = await createLocalDestination(account, connection.bankName);
				if (identity) await invalidateCacheOperation(queryClient, identity, "account");
			}
			await bankSyncApi.saveBinding(connection.id, {
				creditCardId: card && target !== "none" ? target : null,
				financialAccountId: !card && target !== "none" ? target : null,
				paused,
				remoteAccountId: account.id,
			});
			setDestination(target);
			showToast(
				target === "none" ? "Vínculo removido" : paused ? "Vínculo pausado" : "Vínculo salvo",
				"positive",
			);
			await onSaved();
		} catch (error) {
			showToast(error instanceof Error ? error.message : "Não foi possível salvar vínculo", "negative");
		} finally {
			setPending(false);
		}
	};
	return (
		<div className="space-y-3 rounded-lg border p-4">
			<div>
				<p className="font-medium">{account.name}</p>
				<p className="text-muted-foreground text-xs">
					{card
						? "Cartão de crédito"
						: investment
							? "Renda fixa"
							: account.kind === "BANK"
								? "Conta bancária"
								: "Tipo indisponível"}{" "}
					- {binding?.paused ? "Pausado" : binding ? "Vinculado" : "Sem vínculo"}
				</p>
			</div>
			{errors.map((message, i) => (
				<Callout key={i} role="alert">
					{message}
				</Callout>
			))}
			<CustomSelect
				disabled={pending || !supported}
				label="Destino local"
				onValueChange={setDestination}
				options={[
					{ label: "Não importar esta conta", special: true, value: "none" },
					{
						label: card
							? "Criar cartão automaticamente"
							: investment
								? "Criar conta de renda fixa automaticamente"
								: "Criar conta automaticamente",
						special: true,
						value: CREATE_DESTINATION,
					},
					...options,
				]}
				placeholder="Selecione conta ou cartão"
				searchable
				value={destination}
			/>
			<ActionGroup>
				<Button disabled={pending} onClick={() => void save(destination)} size="sm">
					<LuSave />
					Salvar vínculo
				</Button>
				{binding && (
					<>
						<Button
							disabled={pending}
							onClick={() =>
								void save(
									binding.creditCardId ?? binding.financialAccountId!,
									!binding.paused,
								)
							}
							size="sm"
							variant="outline"
						>
							{binding.paused ? <LuPlay /> : <LuPause />}
							{binding.paused ? "Retomar" : "Pausar"}
						</Button>
						<Button
							disabled={pending}
							onClick={() => void save("none")}
							size="sm"
							variant="outline"
						>
							<LuUnplug />
							Desvincular
						</Button>
					</>
				)}
				{!investment && (
					<Button
						aria-expanded={showTransactions}
						onClick={() => setShowTransactions(shown => !shown)}
						size="sm"
						variant="outline"
					>
						<LuListChecks />
						{showTransactions ? "Ocultar transações" : "Ver transações"}
					</Button>
				)}
			</ActionGroup>
			{showTransactions && <RemoteTransactions accountId={account.id} connectionId={connection.id} />}
		</div>
	);
}
