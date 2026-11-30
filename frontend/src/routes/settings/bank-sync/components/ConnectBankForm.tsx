import { useState } from "react";
import { LuLink } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { FormField } from "@/components/ui/FormField";
import { bankSyncApi, type BankSyncInstitution, type BankSyncProvider } from "@/lib/api";
import { InstitutionPicker } from "./InstitutionPicker";
import type { PendingAuthorization } from "./types";

const PRODUCTS = [
	{ label: "Conta", value: "ACCOUNT" },
	{ label: "Cartão", value: "CREDIT_CARD_ACCOUNT" },
] as const;

const digits = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);

function formatCpf(value: string) {
	return value
		.replace(/^(\d{3})(\d)/, "$1.$2")
		.replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
		.replace(/\.(\d{3})(\d)/, ".$1-$2");
}

function formatCnpj(value: string) {
	return value
		.replace(/^(\d{2})(\d)/, "$1.$2")
		.replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
		.replace(/\.(\d{3})(\d)/, ".$1/$2")
		.replace(/(\d{4})(\d)/, "$1-$2");
}

export function ConnectBankForm({
	onConnected,
	providers,
}: {
	onConnected: (result: PendingAuthorization) => Promise<void>;
	providers: BankSyncProvider[];
}) {
	const [providerId, setProviderId] = useState(providers[0]?.id ?? "");
	const [institution, setInstitution] = useState<BankSyncInstitution | null>(null);
	const [cpf, setCpf] = useState("");
	const [business, setBusiness] = useState(false);
	const [cnpj, setCnpj] = useState("");
	const [products, setProducts] = useState<string[]>(PRODUCTS.map(product => product.value));
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const allowsBusiness = institution?.type === "BUSINESS" || institution?.type === "BOTH";
	const useBusiness = allowsBusiness && business;
	const valid =
		Boolean(institution) &&
		cpf.length === 11 &&
		(!useBusiness || cnpj.length === 14) &&
		products.length > 0;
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
						businessTaxId: useBusiness ? cnpj : null,
						institutionId: institution.id,
						products,
						provider: providerId,
						taxId: cpf,
					});
					setCpf("");
					setCnpj("");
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
					options={providers.map(provider => ({ label: provider.name, value: provider.id }))}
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
			<FormField
				autoComplete="off"
				id="bank-sync-cpf"
				inputMode="numeric"
				label="CPF"
				name="bank-sync-cpf"
				onChange={event => setCpf(digits(event.currentTarget.value, 11))}
				placeholder="000.000.000-00"
				required
				type="text"
				value={formatCpf(cpf)}
			/>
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
			{useBusiness && (
				<FormField
					autoComplete="off"
					id="bank-sync-cnpj"
					inputMode="numeric"
					label="CNPJ"
					name="bank-sync-cnpj"
					onChange={event => setCnpj(digits(event.currentTarget.value, 14))}
					placeholder="00.000.000/0000-00"
					required
					type="text"
					value={formatCnpj(cnpj)}
				/>
			)}
			<div className="space-y-1">
				<p className="text-sm font-medium">Produtos</p>
				<div className="flex flex-wrap gap-2">
					{PRODUCTS.map(product => (
						<CheckboxField
							checkboxProps={{
								checked: products.includes(product.value),
								onCheckedChange: checked =>
									setProducts(current =>
										checked === true
											? [...current, product.value]
											: current.filter(value => value !== product.value),
									),
							}}
							key={product.value}
						>
							{product.label}
						</CheckboxField>
					))}
				</div>
			</div>
			<p className="text-muted-foreground text-sm">
				Você será levado ao seu banco para autorizar. O link de autorização expira em cerca de 1
				minuto: abra-o assim que for gerado. CPF e CNPJ são usados apenas para criar a autorização e
				não ficam salvos.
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
