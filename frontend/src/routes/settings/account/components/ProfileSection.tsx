import { type SyntheticEvent, useState } from "react";
import { LuUser } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { authClient, getAuthErrorMessage } from "@/lib/auth-client";
import { showToast, useAuthStore } from "@/stores";
import { AccountSection } from "./AccountSection";

export function ProfileSection({ name }: { name: string }) {
	const [value, setValue] = useState(name);
	const [saving, setSaving] = useState(false);
	const trimmed = value.trim();

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSaving(true);
		try {
			const { error } = await authClient.updateUser({ name: trimmed });
			if (error) {
				showToast(getAuthErrorMessage(error), "negative");
				return;
			}
			useAuthStore.setState(state => (state.user ? { user: { ...state.user, name: trimmed } } : state));
			showToast("Nome atualizado", "positive");
		} catch {
			showToast("Servidor indisponível. Tente novamente em instantes.", "negative");
		} finally {
			setSaving(false);
		}
	};

	return (
		<AccountSection
			description="Como você aparece no Zaimu e para quem compartilha dados com você."
			title="Perfil"
		>
			<form className="grid gap-4" onSubmit={submit}>
				<FormField
					autoComplete="name"
					id="account-name"
					label="Nome"
					leading={<LuUser className="size-4" />}
					name="name"
					onChange={event => setValue(event.currentTarget.value)}
					placeholder="Ex: Maria Silva"
					required
					value={value}
				/>
				<ActionGroup className="ml-auto">
					<Button disabled={saving || !trimmed || trimmed === name} type="submit">
						Salvar
					</Button>
				</ActionGroup>
			</form>
		</AccountSection>
	);
}
