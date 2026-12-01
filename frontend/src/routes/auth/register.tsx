import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { type SyntheticEvent, useState } from "react";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { useAuthStore } from "@/stores";
import {
	AuthAlert,
	AuthField,
	AuthPrompt,
	AuthShell,
	AuthSubmitButton,
	EmailField,
	isEmail,
	newPasswordError,
	PasswordField,
} from "./components";

function RegisterPage() {
	const navigate = useNavigate();
	const { clearError, error, isLoading, register } = useAuthStore();
	const [name, setName] = useDebouncedInput("", clearError);
	const [email, setEmail] = useDebouncedInput("", clearError);
	const [password, setPassword] = useState("");
	const [confirmation, setConfirmation] = useState("");
	const [invalid, setInvalid] = useState<string | null>(null);
	const message = invalid ?? error;
	const change = (set: (value: string) => void) => (value: string) => {
		setInvalid(null);
		set(value);
	};

	const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		const problem =
			name.trim().length < 2
				? "Informe seu nome completo."
				: !isEmail(email)
					? "Informe um e-mail válido."
					: newPasswordError(password, confirmation);
		setInvalid(problem);
		if (problem) return;
		if (!(await register(name.trim(), email.trim(), password))) return;
		await navigate({ search: { sent: email.trim() }, to: "/auth/verify-email" });
	};

	return (
		<AuthShell
			back={{ to: "/auth" }}
			description="Crie sua conta para sincronizar cartões, compras e demais dados entre dispositivos."
			eyebrow="Nova conta"
			title="Comece seu controle financeiro"
		>
			{message && <AuthAlert message={message} />}
			<form className="flex flex-col gap-3 lg:gap-3.5" noValidate onSubmit={handleSubmit}>
				<AuthField
					autoComplete="name"
					id="name"
					label="Nome"
					name="name"
					onChange={event => change(setName)(event.currentTarget.value)}
					placeholder="Ex: Seu nome completo"
					required
					type="text"
					value={name}
				/>
				<EmailField onChange={change(setEmail)} value={email} />
				<PasswordField
					autoComplete="new-password"
					id="password"
					label="Senha"
					onChange={change(setPassword)}
					placeholder="Crie uma senha segura"
					showStrength
					value={password}
				/>
				<PasswordField
					autoComplete="new-password"
					id="password-confirmation"
					label="Confirmar senha"
					onChange={change(setConfirmation)}
					placeholder="Digite a senha novamente"
					valid={Boolean(confirmation) && confirmation === password}
					value={confirmation}
				/>
				<AuthSubmitButton label="Criar conta" loading={isLoading} loadingLabel="Criando…" />
			</form>
			<AuthPrompt label="Entrar" question="Já tem conta?" to="/auth" />
		</AuthShell>
	);
}

export const Route = createFileRoute("/auth/register")({ component: RegisterPage });
