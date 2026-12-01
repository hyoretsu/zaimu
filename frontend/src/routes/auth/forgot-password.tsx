import { createFileRoute } from "@tanstack/react-router";
import { type SyntheticEvent, useState } from "react";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { authClient } from "@/lib/auth-client";
import {
	AuthAlert,
	AuthLinkButton,
	authRequestError,
	AuthShell,
	AuthSubmitButton,
	EmailField,
	isEmail,
	NewPasswordForm,
	OtpStep,
} from "./components";

type Step = "code" | "done" | "email" | "password";

function ForgotPasswordPage() {
	const [email, setEmail] = useDebouncedInput("", () => undefined);
	const [step, setStep] = useState<Step>("email");
	// Kept in memory only: the code must not reach the URL or storage.
	const [code, setCode] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const address = email.trim();

	// The server answers the same way whether or not the account exists.
	const sendCode = () =>
		authRequestError(() => authClient.emailOtp.requestPasswordReset({ email: address }));

	const handleEmail = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!isEmail(address)) return setError("Informe um e-mail válido.");
		setLoading(true);
		const problem = await sendCode();
		setLoading(false);
		setError(problem);
		if (!problem) setStep("code");
	};

	const checkCode = async (otp: string) => {
		const problem = await authRequestError(() =>
			authClient.emailOtp.checkVerificationOtp({ email: address, otp, type: "forget-password" }),
		);
		if (problem) return problem;
		setCode(otp);
		setError(null);
		setStep("password");
		return null;
	};

	const savePassword = async (password: string) => {
		setLoading(true);
		setError(null);
		const problem = await authRequestError(() =>
			authClient.emailOtp.resetPassword({ email: address, otp: code, password }),
		);
		setLoading(false);
		if (problem) return setError(problem);
		setStep("done");
	};

	const backTo = (previous: Step) => ({
		onClick: () => {
			setError(null);
			setStep(previous);
		},
	});

	if (step === "code")
		return (
			<AuthShell
				back={backTo("email")}
				description={`Se existir uma conta para ${address}, enviamos um código de 6 dígitos. Ele expira em 10 minutos.`}
				eyebrow="Verificação"
				title="Digite o código"
			>
				<OtpStep initialError={error} onResend={sendCode} onSubmit={checkCode} />
			</AuthShell>
		);

	if (step === "password")
		return (
			<AuthShell
				back={backTo("code")}
				description="Redefinir a senha encerra as outras sessões."
				eyebrow="Quase lá"
				title="Defina uma nova senha"
			>
				<NewPasswordForm error={error} loading={loading} onSubmit={savePassword} />
			</AuthShell>
		);

	if (step === "done")
		return (
			<AuthShell
				description="Todas as sessões anteriores foram revogadas. Entre novamente com a nova senha."
				eyebrow="Tudo certo"
				title="Senha alterada"
			>
				<AuthLinkButton label="Entrar com a nova senha" to="/auth" />
			</AuthShell>
		);

	return (
		<AuthShell
			back={{ to: "/auth" }}
			description="Enviaremos um código de uso único. A resposta é a mesma mesmo quando o endereço não está cadastrado."
			eyebrow="Recuperação de acesso"
			title="Recupere sua senha"
		>
			{error && <AuthAlert message={error} />}
			<form className="flex flex-col gap-3 lg:gap-3.5" noValidate onSubmit={handleEmail}>
				<EmailField
					onChange={value => {
						setError(null);
						setEmail(value);
					}}
					value={email}
				/>
				<AuthSubmitButton label="Enviar código" loading={loading} loadingLabel="Enviando…" />
			</form>
		</AuthShell>
	);
}

export const Route = createFileRoute("/auth/forgot-password")({ component: ForgotPasswordPage });
