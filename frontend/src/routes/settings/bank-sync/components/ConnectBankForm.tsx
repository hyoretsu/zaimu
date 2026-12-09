import { useState } from "react";
import { LuLink } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { FormField } from "@/components/ui/FormField";
import { bankSyncApi, type BankSyncInstitution, type BankSyncProvider } from "@/lib/api";
import { sortByLabel } from "@/lib/sort-by-label";
import { InstitutionPicker } from "./InstitutionPicker";
import type { PendingAuthorization } from "./types";

const digits = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);

/** Applies a provider mask such as `000.000.000-00`, where each `0` takes the next digit. */
function applyMask(value: string, mask: string) {
	let index = 0;
	let result = "";
	for (const char of mask) {
		if (index >= value.length) break;
		if (char === "0") result += value[index++];
		else result += char;
	}
	return result;
}

export function ConnectBankForm({
	onConnected,
	providers,
}: {
	onConnected: (result: PendingAuthorization) => Promise<void>;
	providers: BankSyncProvider[];
}) {
	const [providerId, setProviderId] = useState(providers[0]?.id ?? "");
	const credentials = providers.find(provider => provider.id === providerId)?.credentials ?? null;
	const personal = credentials?.personal;
	const businessField = credentials?.business ?? null;
	const [institution, setInstitution] = useState<BankSyncInstitution | null>(null);
	const [taxId, setTaxId] = useState("");
	const [business, setBusiness] = useState(false);
	const [businessTaxId, setBusinessTaxId] = useState("");
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const allowsBusiness =
		Boolean(businessField) && (institution?.type === "BUSINESS" || institution?.type === "BOTH");
	const useBusiness = allowsBusiness && business;
	const valid =
		Boolean(institution && personal) &&
		taxId.length === personal?.digits &&
		(!useBusiness || businessTaxId.length === businessField?.digits);
	return (
		<form
			className="space-y-4"
			onSubmit={async event => {
				event.preventDefault();
				if (!institution || !valid) return;
				setPending(true);
				setError(null);
				try {
					const result = await bankSyncApi.connect({
						businessTaxId: useBusiness ? businessTaxId : null,
						institutionId: institution.id,
						provider: providerId,
						taxId,
					});
					setTaxId("");
					setBusinessTaxId("");
					await onConnected({
						authorizeUrl: result.authorizeUrl,
						availableAt: result.availableAt,
						connectionId: result.connection.id,
					});
				} catch (error) {
					setError(error instanceof Error ? error.message : "Não foi possível conectar o banco");
				} finally {
					setPending(false);
				}
			}}
		>
			{providers.length > 1 && (
				<CustomSelect
					label="Provedor"
					onValueChange={id => {
						setProviderId(id);
						setInstitution(null);
					}}
					options={sortByLabel(providers, provider => provider.name).map(provider => ({
						label: provider.name,
						value: provider.id,
					}))}
					placeholder="Selecione o provedor"
					value={providerId}
				/>
			)}
			<InstitutionPicker
				onChange={value => {
					setInstitution(value);
					if (value.type === "PERSONAL") setBusiness(false);
				}}
				provider={providerId}
				value={institution}
			/>
			{personal && (
				<FormField
					autoComplete="off"
					id="bank-sync-tax-id"
					inputMode="numeric"
					label={personal.label}
					name="bank-sync-tax-id"
					onChange={event => setTaxId(digits(event.currentTarget.value, personal.digits))}
					placeholder={personal.mask}
					required
					type="text"
					value={applyMask(taxId, personal.mask)}
				/>
			)}
			{allowsBusiness && (
				<CheckboxField
					checkboxProps={{
						checked: business,
						onCheckedChange: checked => setBusiness(checked === true),
					}}
				>
					Conexão empresarial
				</CheckboxField>
			)}
			{useBusiness && businessField && (
				<FormField
					autoComplete="off"
					id="bank-sync-business-tax-id"
					inputMode="numeric"
					label={businessField.label}
					name="bank-sync-business-tax-id"
					onChange={event =>
						setBusinessTaxId(digits(event.currentTarget.value, businessField.digits))
					}
					placeholder={businessField.mask}
					required
					type="text"
					value={applyMask(businessTaxId, businessField.mask)}
				/>
			)}
			<p className="text-muted-foreground text-sm">
				Você será levado ao seu banco para autorizar. O link de autorização expira em cerca de 1
				minuto: abra-o assim que for gerado. A autorização inclui todos os produtos do banco (contas,
				cartões e, quando disponíveis no Zaimu, investimentos). {personal?.label}
				{businessField ? ` e ${businessField.label}` : ""} são usados apenas para criar a autorização
				e não ficam salvos.
			</p>
			{error && (
				<p className="text-destructive" role="alert">
					{error}
				</p>
			)}
			<ActionGroup>
				<Button disabled={pending || !valid} type="submit">
					<LuLink />
					{pending ? "Gerando link de autorização..." : "Conectar banco"}
				</Button>
			</ActionGroup>
		</form>
	);
}
