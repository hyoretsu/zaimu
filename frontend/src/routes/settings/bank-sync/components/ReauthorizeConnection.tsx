import { useState } from "react";
import { LuKeyRound } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { FormField } from "@/components/ui/FormField";
import { useBankSyncInstitutions } from "@/hooks/use-bank-sync";
import { bankSyncApi, type BankSyncProvider } from "@/lib/api";
import { applyMask, digits } from "./tax-id";
import type { BankSyncConnectionSummary, PendingAuthorization } from "./types";

/** Creates a fresh consent for a connection whose authorization expired, keeping its bindings and history. */
export function ReauthorizeConnection({
	connection,
	onReauthorized,
	provider,
}: {
	connection: BankSyncConnectionSummary;
	onReauthorized: (result: PendingAuthorization) => Promise<void>;
	provider: BankSyncProvider | undefined;
}) {
	const personal = provider?.credentials?.personal;
	const businessField = provider?.credentials?.business ?? null;
	const [open, setOpen] = useState(false);
	const [taxId, setTaxId] = useState("");
	const institutions = useBankSyncInstitutions(provider?.id ?? null);
	const businessOnly =
		Boolean(businessField) &&
		institutions.data?.find(item => item.id === connection.institutionId)?.type === "BUSINESS";
	const [businessChoice, setBusiness] = useState(false);
	const business = businessChoice || businessOnly;
	const [businessTaxId, setBusinessTaxId] = useState("");
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	if (!personal) return null;
	const valid =
		taxId.length === personal.digits && (!business || businessTaxId.length === businessField?.digits);
	if (!open)
		return (
			<ActionGroup>
				<Button onClick={() => setOpen(true)} size="sm" variant="outline">
					<LuKeyRound />
					Reautorizar
				</Button>
			</ActionGroup>
		);
	return (
		<form
			className="space-y-3"
			onSubmit={async event => {
				event.preventDefault();
				if (!valid) return;
				setPending(true);
				setError(null);
				try {
					const result = await bankSyncApi.reauthorizeConnection(connection.id, {
						businessTaxId: business ? businessTaxId : null,
						taxId,
					});
					setTaxId("");
					setBusinessTaxId("");
					setOpen(false);
					await onReauthorized({
						authorizeUrl: result.authorizeUrl,
						availableAt: result.availableAt,
						connectionId: result.connection.id,
					});
				} catch (error) {
					setError(error instanceof Error ? error.message : "Não foi possível reautorizar");
				} finally {
					setPending(false);
				}
			}}
		>
			<p className="text-muted-foreground text-sm">
				Gera uma nova autorização para este banco, mantendo vínculos e histórico. {personal.label}
				{businessField ? ` e ${businessField.label}` : ""} são usados apenas para criá-la e não ficam
				salvos.
			</p>
			<FormField
				autoComplete="off"
				id={`reauthorize-tax-id-${connection.id}`}
				inputMode="numeric"
				label={personal.label}
				name="bank-sync-tax-id"
				onChange={event => setTaxId(digits(event.currentTarget.value, personal.digits))}
				placeholder={personal.mask}
				required
				type="text"
				value={applyMask(taxId, personal.mask)}
			/>
			{businessField && (
				<CheckboxField
					checkboxProps={{
						checked: business,
						disabled: businessOnly,
						onCheckedChange: checked => setBusiness(checked === true),
					}}
				>
					Conexão empresarial
				</CheckboxField>
			)}
			{business && businessField && (
				<FormField
					autoComplete="off"
					id={`reauthorize-business-tax-id-${connection.id}`}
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
			{error && (
				<p className="text-destructive text-sm" role="alert">
					{error}
				</p>
			)}
			<ActionGroup>
				<Button
					disabled={pending}
					onClick={() => setOpen(false)}
					size="sm"
					type="button"
					variant="outline"
				>
					Descartar
				</Button>
				<Button disabled={pending || !valid} size="sm" type="submit">
					<LuKeyRound />
					{pending ? "Gerando link de autorização..." : "Gerar nova autorização"}
				</Button>
			</ActionGroup>
		</form>
	);
}
