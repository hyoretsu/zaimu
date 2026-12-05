import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { dataService } from "@/lib/dataService";
import { useAuthStore } from "@/stores";
import { AuthLinkButton } from "./AuthLinkButton";
import { AuthShell } from "./AuthShell";
import { authRequestError } from "./otp-error";
import { OtpStep } from "./OtpStep";

/** Confirms an address with the code sent to it. */
export function VerifyEmailCode({ email }: { email: string }) {
	const navigate = useNavigate();
	const [verified, setVerified] = useState(false);

	const verify = async (otp: string) => {
		const problem = await authRequestError(() => authClient.emailOtp.verifyEmail({ email, otp }));
		if (problem) return problem;
		// The server signs the user in once the address is confirmed.
		await useAuthStore.getState().initialize();
		if (useAuthStore.getState().isAuthenticated) {
			void dataService.sync.syncAll();
			await navigate({ to: "/" });
			return problem;
		}
		setVerified(true);
		return problem;
	};
	const resend = () =>
		authRequestError(() =>
			authClient.emailOtp.sendVerificationOtp({ email, type: "email-verification" }),
		);

	if (verified)
		return (
			<AuthShell
				description="Seu endereço foi confirmado. Agora você já pode entrar com segurança."
				eyebrow="Tudo certo"
				title="E-mail confirmado"
			>
				<AuthLinkButton label="Entrar" to="/auth" />
			</AuthShell>
		);

	return (
		<AuthShell
			back={{ to: "/auth/register" }}
			description={`Enviamos um código de 6 dígitos para ${email}. Verifique também a caixa de spam.`}
			eyebrow="Verificação"
			title="Confirme seu e-mail"
		>
			<OtpStep onResend={resend} onSubmit={verify} />
		</AuthShell>
	);
}
