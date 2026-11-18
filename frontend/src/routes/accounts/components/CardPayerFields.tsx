import { useQuery } from "@tanstack/react-query";
import { isReadOnly, rowsOwnedBy, useAccountOptionLabel } from "@/components/sharing";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { FormSection } from "@/components/ui/FormSection";
import { Skeleton } from "@/components/ui/Skeleton";
import { dataService } from "@/lib/dataService";
import { queryKeys, useCacheIdentity } from "@/lib/query-cache";

export function CardPayerFields({
	enabled,
	onEnabledChange,
	onPayerChange,
	ownerId,
	payer,
}: {
	enabled: boolean;
	onEnabledChange: (value: boolean) => void;
	onPayerChange: (value: string | null) => void;
	/** Owner of a card being created (`""` for the user); narrows payers to that owner's accounts. */
	ownerId?: string;
	payer: string | null;
}) {
	const identity = useCacheIdentity();
	const optionLabel = useAccountOptionLabel();
	const accounts = useQuery({
		queryFn: () => dataService.accounts.getAll(),
		queryKey: queryKeys.accounts.list(identity!),
	});
	if (accounts.isPending) return <Skeleton className="h-28" />;
	if (accounts.isError)
		return <p className="text-destructive text-sm">Não foi possível carregar contas pagadoras.</p>;
	const payerAccount = (accounts.data ?? []).find(account => account.id === payer);
	return (
		<FormSection
			summary={payerAccount ? optionLabel(payerAccount) : "Usar conta padrão para faturas"}
			title="Conta pagadora"
		>
			<CustomSelect
				hideLabel
				label="Conta pagadora"
				onValueChange={value => onPayerChange(value === "primary" ? null : value)}
				options={[
					{ label: "Usar conta padrão para faturas", special: true, value: "primary" },
					...(ownerId === undefined
						? (accounts.data ?? [])
						: rowsOwnedBy(accounts.data ?? [], ownerId)
					)
						.filter(
							account =>
								!["CREDIT_CARD", "REWARDS"].includes(account.type) && !isReadOnly(account),
						)
						.map(account => ({
							label: optionLabel(account),
							value: account.id,
						})),
				]}
				placeholder="Selecione a conta pagadora"
				searchable
				value={payer ?? "primary"}
			/>
			<CheckboxField
				checkboxProps={{
					checked: enabled,
					id: "payment-suggestions",
					onCheckedChange: value => onEnabledChange(value === true),
				}}
			>
				Sugerir pagamento de faturas fechadas
			</CheckboxField>
			<p className="text-muted-foreground text-xs">
				Sugestões exigem revisão. Nenhum pagamento automático.
			</p>
		</FormSection>
	);
}
