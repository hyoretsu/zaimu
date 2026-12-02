import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { type SyntheticEvent, useState } from "react";
import { LuLock, LuSmartphone } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { dataService } from "@/lib/dataService";
import { useAuthStore } from "@/stores";
import {
	AuthAlert,
	AuthPrompt,
	AuthShell,
	AuthSubmitButton,
	BootOverlay,
	EmailField,
	isEmail,
	PasswordField,
} from "./components";

function LoginPage() {
	const navigate = useNavigate();
	const { transfer } = Route.useSearch();
	const { clearError, enableGuestMode, error, isLoading, login } = useAuthStore();
	const [email, setEmail] = useDebouncedInput("", clearError);
	const [password, setPassword] = useState("");
	const [invalid, setInvalid] = useState<string | null>(null);
	const [boot, setBoot] = useState<"guest" | "login" | null>(null);
	const message = invalid ?? error;

	const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		const problem = !isEmail(email) ? "Informe um e-mail válido." : password ? null : "Digite sua senha.";
		setInvalid(problem);
		if (problem) return;
		if (!(await login(email.trim(), password))) {
			// The server has just sent a fresh code to this unconfirmed address.
			if (useAuthStore.getState().needsEmailVerification)
				await navigate({ search: { sent: email.trim() }, to: "/auth/verify-email" });
			return;
		}
		void dataService.sync.syncAll();
		setBoot("login");
	};

	const continueAsGuest = () => {
		enableGuestMode();
		setBoot("guest");
	};

	const enterApp = () => {
		void navigate(boot === "login" && transfer ? { search: { transfer }, to: "/" } : { to: "/" });
	};

	return (
		<AuthShell
			eyebrow="Bem-vindo de volta"
			overlay={boot && <BootOverlay kind={boot} onDone={enterApp} />}
			title="Entre para ver suas finanças"
		>
			{message && <AuthAlert message={message} />}
			<form className="flex flex-col gap-3 lg:gap-3.5" noValidate onSubmit={handleSubmit}>
				<EmailField
					onChange={value => {
						setInvalid(null);
						setEmail(value);
					}}
					value={email}
				/>
				<PasswordField
					autoComplete="current-password"
					id="password"
					label="Senha"
					labelAction={
						<Link className="zauth-link leading-none" to="/auth/forgot-password">
							Esqueci minha senha
						</Link>
					}
					onChange={value => {
						setInvalid(null);
						setPassword(value);
					}}
					placeholder="Digite sua senha"
					value={password}
				/>
				<AuthSubmitButton
					label="Entrar"
					loading={isLoading || boot === "login"}
					loadingLabel="Entrando…"
				/>
			</form>
			<div className="grid gap-3.5">
				<div className="flex items-center gap-3 text-xs text-(--za-faint)">
					<span className="h-px flex-1 bg-(--za-line)" /> ou{" "}
					<span className="h-px flex-1 bg-(--za-line)" />
				</div>
				<Button className="zauth-button" onClick={continueAsGuest} type="button" variant="outline">
					<LuSmartphone /> Continuar como convidado
				</Button>
			</div>
			<AuthPrompt label="Criar conta" question="Ainda não tem conta?" to="/auth/register" />
			<p className="flex items-center justify-center gap-2 text-xs text-(--za-faint)">
				<LuLock className="size-3.5" /> Sessão segura e dados isolados
			</p>
		</AuthShell>
	);
}

export const Route = createFileRoute("/auth/")({
	component: LoginPage,
	validateSearch: (search: Record<string, unknown>): { transfer?: string } => ({
		transfer:
			typeof search.transfer === "string" && /^[a-zA-Z0-9-]{1,36}$/.test(search.transfer)
				? search.transfer
				: undefined,
	}),
});
