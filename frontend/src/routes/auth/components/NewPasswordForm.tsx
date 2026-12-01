import { useState } from "react";
import { AuthAlert } from "./AuthAlert";
import { AuthSubmitButton } from "./AuthSubmitButton";
import { PasswordField } from "./PasswordField";
import { newPasswordError } from "./validation";

export function NewPasswordForm({
	error,
	loading,
	onSubmit,
}: {
	error?: string | null;
	loading: boolean;
	onSubmit: (password: string) => void;
}) {
	const [password, setPassword] = useState("");
	const [confirmation, setConfirmation] = useState("");
	const [invalid, setInvalid] = useState<string | null>(null);
	const message = invalid ?? error;
	const change = (set: (value: string) => void) => (value: string) => {
		setInvalid(null);
		set(value);
	};

	return (
		<form
			className="flex flex-col gap-3 lg:gap-3.5"
			noValidate
			onSubmit={event => {
				event.preventDefault();
				const problem = newPasswordError(password, confirmation);
				setInvalid(problem);
				if (!problem) onSubmit(password);
			}}
		>
			{message && <AuthAlert message={message} />}
			<PasswordField
				autoComplete="new-password"
				id="password"
				label="Nova senha"
				onChange={change(setPassword)}
				placeholder="Crie uma senha segura"
				showStrength
				value={password}
			/>
			<PasswordField
				autoComplete="new-password"
				id="password-confirmation"
				label="Confirmar nova senha"
				onChange={change(setConfirmation)}
				placeholder="Digite a senha novamente"
				valid={Boolean(confirmation) && confirmation === password}
				value={confirmation}
			/>
			<AuthSubmitButton label="Salvar nova senha" loading={loading} loadingLabel="Salvando…" />
		</form>
	);
}
