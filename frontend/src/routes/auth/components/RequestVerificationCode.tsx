import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useDebouncedInput } from "@/hooks/use-debounced-input";
import { authClient } from "@/lib/auth-client";
import { AuthAlert } from "./AuthAlert";
import { AuthShell } from "./AuthShell";
import { AuthSubmitButton } from "./AuthSubmitButton";
import { EmailField } from "./EmailField";
import { authRequestError } from "./otp-error";
import { isEmail } from "./validation";

/** For visitors who reach the confirmation page without an address. */
export function RequestVerificationCode() {
	const navigate = useNavigate();
	const [email, setEmail] = useDebouncedInput("", () => undefined);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);

	return (
		<AuthShell
			back={{ to: "/auth" }}
			description="Informe o e-mail do cadastro para receber um novo código de confirmação."
			eyebrow="Verificação"
			title="Confirme seu e-mail"
		>
			{error && <AuthAlert message={error} />}
			<form
				className="flex flex-col gap-3 lg:gap-3.5"
				noValidate
				onSubmit={async event => {
					event.preventDefault();
					const address = email.trim();
					if (!isEmail(address)) return setError("Informe um e-mail válido.");
					setLoading(true);
					const problem = await authRequestError(() =>
						authClient.emailOtp.sendVerificationOtp({
							email: address,
							type: "email-verification",
						}),
					);
					setLoading(false);
					setError(problem);
					if (!problem) await navigate({ search: { sent: address }, to: "/auth/verify-email" });
				}}
			>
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
