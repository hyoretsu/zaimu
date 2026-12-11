import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LuExternalLink } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { CatSpinner } from "@/components/ui/ZaimuLoader";
import { authClient } from "@/lib/auth-client";
import { dataService } from "@/lib/dataService";
import { useAuthStore } from "@/stores";
import { AuthAlert } from "./AuthAlert";
import { AuthLinkButton } from "./AuthLinkButton";
import { AuthShell } from "./AuthShell";

const content = {
	error: {
		description: "Este link é inválido, expirou ou já foi utilizado.",
		title: "Não foi possível confirmar",
	},
	loading: { description: "Validando seu link de uso único…", title: "Confirmando e-mail" },
	success: {
		description: "Seu endereço foi confirmado. Agora você já pode entrar com segurança.",
		title: "E-mail confirmado",
	},
};

/** Landing page of confirmation links already sent by e-mail; new sign-ups use a code instead. */
export function VerifyEmailLink({ token }: { token: string }) {
	const navigate = useNavigate();
	const [status, setStatus] = useState<keyof typeof content>("loading");

	useEffect(() => {
		const controller = new AbortController();
		void authClient.verifyEmail({ fetchOptions: { signal: controller.signal }, query: { token } }).then(
			async ({ error }) => {
				if (controller.signal.aborted) return;
				if (error) return setStatus("error");
				// The server signs the user in once the address is confirmed.
				await useAuthStore.getState().initialize();
				if (controller.signal.aborted) return;
				if (useAuthStore.getState().isAuthenticated) {
					void dataService.sync.syncAll();
					await navigate({ to: "/" });
					return;
				}
				setStatus("success");
			},
			() => {
				if (!controller.signal.aborted) setStatus("error");
			},
		);
		return () => controller.abort();
	}, [navigate, token]);

	const openApp = () => {
		window.location.href = `zaimu://auth/verify-email?token=${encodeURIComponent(token)}`;
	};

	return (
		<AuthShell
			description={content[status].description}
			eyebrow="Verificação"
			title={content[status].title}
		>
			{status === "loading" && (
				<div className="flex justify-center">
					<CatSpinner size={48} />
				</div>
			)}
			{status === "success" && <AuthLinkButton label="Entrar" to="/auth" />}
			{status === "error" && (
				<>
					<AuthAlert message="Peça um código e tente novamente." />
					<AuthLinkButton label="Receber um código" to="/auth/verify-email" />
				</>
			)}
			{status !== "loading" && (
				<Button className="zauth-button" onClick={openApp} type="button" variant="outline">
					<LuExternalLink /> Abrir no aplicativo
				</Button>
			)}
		</AuthShell>
	);
}
