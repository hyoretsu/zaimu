import { useQuery, useQueryClient } from "@tanstack/react-query";
import { decimalToUnits } from "@zaimu/finance/asset-amount";
import { cryptoAssets } from "@zaimu/finance/crypto-assets";
import { useState } from "react";
import { CurrencySelect } from "@/components/currency";
import { NetworkPicker } from "@/components/network-suggestions";
import { useAccountOptionLabel } from "@/components/sharing";
import { AssetAmountField } from "@/components/ui/AssetAmountField";
import { Button } from "@/components/ui/Button";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateField } from "@/components/ui/DateField";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { runBackgroundModalAction } from "@/lib/background-modal-actions";
import type { BalanceAdjustment } from "@/lib/balance-adjustment";
import { dataService } from "@/lib/dataService";
import { getLocalDateKey, parseLocalDate } from "@/lib/date";
import { compareFinancialAccountsByOptionLabel } from "@/lib/financial-account";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";

export interface BalanceAdjustmentDraft {
	adjustment: BalanceAdjustment | null;
	assetCode?: string;
	balance: string;
	date: string;
	financialAccountId: string;
	networkId?: string | null;
}

export function BalanceAdjustmentForm({
	adjustment,
	existingAdjustments,
	initialDraft,
	institutionId,
	onClose,
}: {
	adjustment: BalanceAdjustment | null;
	existingAdjustments: BalanceAdjustment[];
	initialDraft?: BalanceAdjustmentDraft;
	/** Restricts the selectable accounts to one institution (`null` = accounts without institution). */
	institutionId?: string | null;
	onClose: () => void;
}) {
	const accountLabel = useAccountOptionLabel();
	const identity = useCacheIdentity();
	const queryClient = useQueryClient();
	const [balance, setBalance] = useState(
		initialDraft?.balance ?? (adjustment ? String(adjustment.balance) : ""),
	);
	const [date, setDate] = useState(
		initialDraft?.date || adjustment?.date.slice(0, 10) || getLocalDateKey(),
	);
	const [financialAccountId, setFinancialAccountId] = useState(
		initialDraft?.financialAccountId ?? adjustment?.financialAccountId ?? "",
	);
	const accountsQuery = useQuery({
		enabled: identity !== null,
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	const accounts = (accountsQuery.data ?? [])
		.filter(
			account =>
				(institutionId === undefined || (account.institutionId ?? null) === institutionId) &&
				account.type !== "CREDIT_CARD" &&
				(account.type !== "REWARDS" || account.rewardsAccount?.kind === "CASHBACK"),
		)
		.toSorted(compareFinancialAccountsByOptionLabel);
	const selectedAccount = accounts.find(account => account.id === financialAccountId);
	const defaultAssetCode = selectedAccount?.yieldCurrency ?? selectedAccount?.assets[0]?.assetCode ?? "";
	// Adjustments are per currency: accounts without a default currency pick one explicitly.
	const [pickedAssetCode, setPickedAssetCode] = useState(
		initialDraft?.assetCode ?? adjustment?.assetCode ?? "",
	);
	const assetCode = pickedAssetCode || defaultAssetCode;
	const isCrypto = selectedAccount?.type === "CRYPTO";
	// Crypto holdings live on a network: the adjustment names the one it corrects.
	const [pickedNetworkId, setPickedNetworkId] = useState<string | null>(
		initialDraft?.networkId ?? adjustment?.networkId ?? null,
	);
	const networkId = isCrypto
		? (pickedNetworkId ?? (pickedAssetCode ? null : (selectedAccount?.assets[0]?.networkId ?? null)))
		: null;
	const [error, setError] = useState<string | null>(null);
	const save = (form: HTMLFormElement) => {
		const values = new FormData(form);
		const submittedBalance = String(values.get("balance") ?? "").trim();
		const selectedAccount = accounts.find(account => account.id === financialAccountId);
		if (
			!financialAccountId ||
			!selectedAccount ||
			!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
			getLocalDateKey(parseLocalDate(date)) !== date ||
			!submittedBalance ||
			!assetCode ||
			(selectedAccount.type === "CRYPTO" && !networkId) ||
			!/^-?\d{1,20}(\.\d{1,18})?$/.test(submittedBalance)
		) {
			setError(
				selectedAccount?.type === "CRYPTO" && !networkId
					? "Selecione a rede do ativo antes de salvar."
					: "Preencha conta, data e saldo válido antes de salvar.",
			);
			return;
		}
		try {
			decimalToUnits(submittedBalance, assetCode);
		} catch {
			setError("Informe um saldo válido para a moeda da conta.");
			return;
		}
		if (
			existingAdjustments.some(
				existing =>
					existing.id !== adjustment?.id &&
					existing.financialAccountId === financialAccountId &&
					existing.assetCode === assetCode &&
					(existing.networkId ?? null) === networkId &&
					existing.date.slice(0, 10) === date,
			)
		) {
			setError(
				"Já existe um ajuste para este ativo e rede nesta conta e data. Edite o ajuste existente.",
			);
			return;
		}
		const draft = {
			adjustment,
			assetCode,
			balance: submittedBalance,
			date,
			financialAccountId,
			networkId,
		};
		const data = {
			assetCode: draft.assetCode,
			balance: draft.balance,
			date: draft.date,
			financialAccountId: draft.financialAccountId,
			...(networkId ? { networkId } : {}),
		};
		runBackgroundModalAction({
			cache: { client: queryClient, operations: ["transaction"] },
			close: onClose,
			conflictKey: `balance-adjustment:${adjustment?.id ?? financialAccountId}`,
			failureMessage: "Não foi possível salvar o ajuste de saldo.",
			loadingMessage: "Salvando ajuste de saldo...",
			recovery: { entityId: adjustment?.id, kind: "balance-adjustment", payload: draft },
			run: () =>
				adjustment
					? dataService.balanceAdjustments.update(adjustment.id, data)
					: dataService.balanceAdjustments.create(data),
			successMessage: "Ajuste de saldo salvo.",
		});
	};
	return (
		<Dialog onOpenChange={open => !open && onClose()} open>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>
						{adjustment ? "Editar ajuste de saldo" : "Novo ajuste de saldo"}
					</DialogTitle>
					<DialogDescription>
						Informe o saldo real da conta ao fim deste dia. Movimentações anteriores recalculam a
						diferença automaticamente.
					</DialogDescription>
				</DialogHeader>
				<form
					className="flex min-h-0 flex-col gap-6 overflow-hidden"
					noValidate
					onSubmit={event => {
						event.preventDefault();
						save(event.currentTarget);
					}}
				>
					<DialogBody>
						<div className="grid gap-4">
							{error ? (
								<p className="text-destructive text-sm" role="alert">
									{error}
								</p>
							) : null}
							<CustomSelect
								label="Conta"
								onValueChange={value => {
									setFinancialAccountId(value);
									if (!adjustment) {
										setPickedAssetCode("");
										setPickedNetworkId(null);
									}
								}}
								options={accounts.map(account => ({
									label: accountLabel(account),
									value: account.id,
								}))}
								placeholder="Selecione a conta"
								required
								searchable
								value={financialAccountId}
							/>
							<DateField
								id="balance-adjustment-date"
								label="Data"
								name="date"
								onValueChange={setDate}
								required
								value={date}
							/>
							{selectedAccount && (
								<CurrencySelect
									allowCrypto={isCrypto}
									currencies={isCrypto ? cryptoAssets.map(asset => asset.code) : undefined}
									disabled={!!adjustment}
									label={isCrypto ? "Ativo" : "Moeda"}
									onValueChange={setPickedAssetCode}
									value={assetCode}
								/>
							)}
							{isCrypto && assetCode && (
								<NetworkPicker
									disabled={!!adjustment}
									onChange={setPickedNetworkId}
									value={networkId}
								/>
							)}
							{assetCode && (
								<AssetAmountField
									assetCode={assetCode}
									id="balance-adjustment-balance"
									label="Saldo real"
									onValueChange={setBalance}
									rawValueName="balance"
									required
									value={balance}
								/>
							)}
						</div>
					</DialogBody>
					<DialogFooter>
						<Button className="cursor-pointer" onClick={onClose} type="button" variant="outline">
							Descartar
						</Button>
						<Button className="cursor-pointer disabled:cursor-not-allowed" type="submit">
							Salvar
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
