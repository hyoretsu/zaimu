import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { LuExternalLink } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { authClient } from "@/lib/auth-client";
import { AuthAlert, AuthLinkButton, AuthShell, NewPasswordForm } from "./components";

export interface ResetSearch {
	token?: string;
}

/** Landing page of reset links already sent by e-mail; new requests use a code instead. */
function ResetPasswordPage() {
	const { token } = Route.useSearch();
	const [status, setStatus] = useState<"idle" | "loading" | "success">("idle");
	const [error, setError] = useState<string | null>(null);

	const savePassword = async (newPassword: string) => {
		if (!token) return;
		setError(null);
		setStatus("loading");
		try {
			const result = await authClient.resetPassword({ newPassword, token });
			if (result.error) {
				setError("Este link é inválido, expirou ou já foi utilizado.");
				setStatus("idle");
				return;
			}
			setStatus("success");
		} catch {
			setError("Não foi possível conectar. Verifique sua conexão e tente novamente.");
			setStatus("idle");
		}
	};

	const openApp = () => {
		window.location.href = `zaimu://auth/reset-password?token=${encodeURIComponent(token ?? "")}`;
	};

	if (status === "success")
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
			description="O link funciona no navegador e no aplicativo. Redefinir a senha encerra as outras sessões."
			eyebrow="Recuperação de acesso"
			title="Defina uma nova senha"
		>
			{token ? (
				<>
					<NewPasswordForm error={error} loading={status === "loading"} onSubmit={savePassword} />
					<Button className="zauth-button" onClick={openApp} type="button" variant="outline">
						<LuExternalLink /> Abrir no aplicativo
					</Button>
				</>
			) : (
				<>
					<AuthAlert message="Link inválido ou expirado." />
					<AuthLinkButton label="Receber um código" to="/auth/forgot-password" />
				</>
			)}
		</AuthShell>
	);
}

export const Route = createFileRoute("/auth/reset-password")({
	component: ResetPasswordPage,
	validateSearch: (search: Record<string, unknown>): ResetSearch => ({
		token: typeof search.token === "string" ? search.token : undefined,
	}),
});
