import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LuUnplug } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { bankSyncKeys, useBankSyncOverview } from "@/hooks/use-bank-sync";
import { bankSyncApi } from "@/lib/api";
import { openExternalUrl } from "@/lib/open-external-url";
import { useCacheIdentity } from "@/lib/query-cache";
import {
	BankSyncLayout,
	ConnectBankForm,
	ConnectionsList,
	SyncProgress,
} from "@/routes/settings/bank-sync/components";
import type { PendingAuthorization } from "@/routes/settings/bank-sync/components/types";
import { showToast, useAuthStore } from "@/stores";

export function BankSyncPage() {
	const authenticated = useAuthStore(s => s.isAuthenticated);
	const identity = useCacheIdentity();
	const overview = useBankSyncOverview({ watchPending: true });
	const client = useQueryClient();
	const [disconnecting, setDisconnecting] = useState(false);
	const [authorization, setAuthorization] = useState<PendingAuthorization | null>(null);
	const refresh = async () => {
		await client.invalidateQueries({ queryKey: bankSyncKeys.overview(identity) });
	};
	const finishBindings = async () => {
		await refresh();
		await bankSyncApi.sync(true);
		await client.invalidateQueries({ queryKey: bankSyncKeys.status(identity) });
	};
	const checkAuthorization = async (connectionId: string) => {
		try {
			client.setQueryData(
				bankSyncKeys.overview(identity),
				await bankSyncApi.refreshConnection(connectionId),
			);
		} catch (error) {
			showToast(
				error instanceof Error ? error.message : "Não foi possível verificar a autorização",
				"negative",
			);
		}
	};
	const connected = async (result: PendingAuthorization) => {
		setAuthorization(result);
		await refresh();
		if (!result.authorizeUrl) {
			showToast("Já existe um link de autorização ativo para este banco.", "info");
			return;
		}
		showToast("Abra agora a autorização: o link expira em cerca de 1 minuto.", "info");
		try {
			await openExternalUrl(result.authorizeUrl);
		} catch {
			showToast("Não foi possível abrir o navegador. Use o botão de autorização.", "negative");
		}
	};
	if (!authenticated)
		return (
			<BankSyncLayout>
				<p>Entre em sua conta para conectar seus bancos.</p>
				<ActionGroup>
					<Button asChild>
						<Link to="/auth">Entrar</Link>
					</Button>
				</ActionGroup>
			</BankSyncLayout>
		);
	if (overview.isPending)
		return (
			<BankSyncLayout>
				<Skeleton className="h-32" />
				<Skeleton className="h-48" />
				<Skeleton className="h-48" />
			</BankSyncLayout>
		);
	if (overview.isError)
		return (
			<BankSyncLayout>
				<p role="alert">{overview.error.message}</p>
				<ActionGroup>
					<Button onClick={() => void overview.refetch()} variant="outline">
						Tentar novamente
					</Button>
				</ActionGroup>
			</BankSyncLayout>
		);
	const data = overview.data;
	const available = data.providers.filter(provider => provider.available);
	const servesCountry = data.providers.some(provider => provider.credentials);
	const countryName = data.country
		? (new Intl.DisplayNames(document.documentElement.lang || "pt-BR", { type: "region" }).of(
				data.country,
			) ?? data.country)
		: null;
	return (
		<BankSyncLayout>
			{!available.length ? (
				<p>
					{servesCountry
						? "Sincronização bancária indisponível neste servidor."
						: countryName
							? `A sincronização bancária ainda não está disponível para ${countryName}. Ela depende de um provedor no país escolhido em Ajustes.`
							: "Escolha seu país em Ajustes para ver se a sincronização bancária está disponível."}
				</p>
			) : (
				<div className="space-y-6">
					<section className="space-y-3">
						<h2 className="text-lg font-semibold">Conectar banco</h2>
						<ConnectBankForm onConnected={connected} providers={available} />
					</section>
					<section className="space-y-3">
						<h2 className="text-lg font-semibold">Conexões e destinos</h2>
						{data.connections.length ? (
							<ConnectionsList
								authorization={authorization}
								connections={data.connections}
								onCheckAuthorization={checkAuthorization}
								onReauthorized={connected}
								onSaved={finishBindings}
								providers={data.providers}
							/>
						) : (
							<p>Nenhuma conexão ainda. Conecte um banco acima para começar.</p>
						)}
						<p className="text-muted-foreground">
							Contas sem vínculo não serão importadas. Vínculos recém-salvos iniciam uma busca.
						</p>
					</section>
					{data.connections.length > 0 && (
						<>
							<p className="text-muted-foreground text-sm">
								Última consulta Zaimu:{" "}
								{data.lastQueriedAt
									? new Date(data.lastQueriedAt).toLocaleString("pt-BR")
									: "Ainda não realizada"}
							</p>
							<SyncProgress onChanged={refresh} />
							<ActionGroup className="ml-auto">
								<ConfirmActionButton
									confirmation="Desconectar todas as conexões e apagar vínculos? Histórico será preservado."
									confirmChildren={
										<>
											<LuUnplug />
											Confirmar
										</>
									}
									disabled={disconnecting}
									onConfirm={async () => {
										setDisconnecting(true);
										try {
											await bankSyncApi.disconnect();
											showToast(
												"Sincronização desconectada. Histórico preservado.",
												"positive",
											);
											await refresh();
										} catch (error) {
											showToast(
												error instanceof Error
													? error.message
													: "Não foi possível desconectar",
												"negative",
											);
										} finally {
											setDisconnecting(false);
										}
									}}
									variant="outline"
								>
									<LuUnplug />
									Desconectar sincronização
								</ConfirmActionButton>
							</ActionGroup>
						</>
					)}
				</div>
			)}
		</BankSyncLayout>
	);
}
