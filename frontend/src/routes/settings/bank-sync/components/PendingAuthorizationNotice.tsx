import { useState } from "react";
import { LuRefreshCw } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { AuthorizationLink } from "./AuthorizationLink";
import type { PendingAuthorization } from "./types";

export function PendingAuthorizationNotice({
	authorization,
	onCheck,
}: {
	authorization: PendingAuthorization | null;
	onCheck: () => Promise<void>;
}) {
	const [checking, setChecking] = useState(false);
	return (
		<div className="bg-muted/40 space-y-3 rounded-lg border p-3 text-sm" role="status">
			{authorization?.authorizeUrl ? (
				<>
					<p>
						Abra agora o link de autorização no seu banco: ele expira em cerca de 1 minuto e só
						funciona uma vez.
					</p>
					<ActionGroup>
						<AuthorizationLink href={authorization.authorizeUrl}>
							Abrir autorização no banco
						</AuthorizationLink>
					</ActionGroup>
				</>
			) : authorization?.availableAt ? (
				<p>
					Já existe um link de autorização ativo para este banco. Um novo poderá ser gerado a partir
					de {new Date(authorization.availableAt).toLocaleString("pt-BR")}.
				</p>
			) : (
				<p>Aguardando você concluir a autorização no banco. Esta tela atualiza sozinha.</p>
			)}
			<ActionGroup>
				<Button
					disabled={checking}
					onClick={async () => {
						setChecking(true);
						try {
							await onCheck();
						} finally {
							setChecking(false);
						}
					}}
					size="sm"
					variant="outline"
				>
					<LuRefreshCw />
					{checking ? "Verificando..." : "Verificar autorização"}
				</Button>
			</ActionGroup>
		</div>
	);
}
