import { type SyntheticEvent, useState } from "react";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { PasswordField } from "@/components/ui/PasswordField";
import { authClient, getAuthErrorMessage } from "@/lib/auth-client";
import { showToast } from "@/stores";
import { AccountSection } from "./AccountSection";

export function PasswordSection() {
	const [current, setCurrent] = useState("");
	const [next, setNext] = useState("");
	const [saving, setSaving] = useState(false);

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSaving(true);
		try {
			const { error } = await authClient.changePassword({
				currentPassword: current,
				newPassword: next,
				revokeOtherSessions: true,
			});
			if (error) {
				showToast(getAuthErrorMessage(error), "negative");
				return;
			}
			setCurrent("");
			setNext("");
			showToast("Senha alterada. Os outros dispositivos foram desconectados", "positive");
		} catch {
			showToast("Servidor indisponível. Tente novamente em instantes.", "negative");
		} finally {
			setSaving(false);
		}
	};

	return (
		<AccountSection description="Ao trocar a senha, as demais sessões são encerradas." title="Senha">
			<form className="grid gap-4" onSubmit={submit}>
				<PasswordField
					autoComplete="current-password"
					id="current-password"
					label="Senha atual"
					onChange={setCurrent}
					placeholder="Sua senha atual"
					value={current}
				/>
				<PasswordField
					autoComplete="new-password"
					description="Mínimo de 8 caracteres."
					id="new-password"
					label="Nova senha"
					onChange={setNext}
					placeholder="Nova senha"
					value={next}
				/>
				<ActionGroup className="ml-auto">
					<Button disabled={saving || next.length < 8 || !current} type="submit">
						Trocar senha
					</Button>
				</ActionGroup>
			</form>
		</AccountSection>
	);
}
