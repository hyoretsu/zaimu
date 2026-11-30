import { type SyntheticEvent, useState } from "react";
import { LuMail } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { authClient, getAuthErrorMessage, publicWebUrl } from "@/lib/auth-client";
import { showToast } from "@/stores";
import { AccountSection } from "./AccountSection";

export function EmailSection({ email, verified }: { email: string; verified: boolean }) {
	const [newEmail, setNewEmail] = useState("");
	const [saving, setSaving] = useState(false);
	const trimmed = newEmail.trim();

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSaving(true);
		try {
			const { error } = await authClient.changeEmail({
				callbackURL: `${publicWebUrl}/settings/account`,
				newEmail: trimmed,
			});
			if (error) {
				showToast(getAuthErrorMessage(error), "negative");
				return;
			}
			setNewEmail("");
			showToast("Enviamos um link de confirmação para o novo e-mail", "positive");
		} catch {
			showToast("Servidor indisponível. Tente novamente em instantes.", "negative");
		} finally {
			setSaving(false);
		}
	};

	return (
		<AccountSection
			description="O novo endereço só passa a valer depois de confirmado pelo link enviado a ele."
			title="E-mail"
		>
			<p className="text-sm">
				<span className="font-medium">{email}</span>
				<span className="text-muted-foreground">
					{" "}
					{verified ? "(verificado)" : "(não verificado)"}
				</span>
			</p>
			<form className="grid gap-4" onSubmit={submit}>
				<FormField
					autoComplete="email"
					id="account-new-email"
					label="Novo e-mail"
					leading={<LuMail className="size-4" />}
					name="newEmail"
					onChange={event => setNewEmail(event.currentTarget.value)}
					placeholder="voce@exemplo.com"
					required
					type="email"
					value={newEmail}
				/>
				<ActionGroup className="ml-auto">
					<Button disabled={saving || !trimmed} type="submit">
						Trocar e-mail
					</Button>
				</ActionGroup>
			</form>
		</AccountSection>
	);
}
