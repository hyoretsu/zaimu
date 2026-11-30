import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LuLogOut, LuMonitorSmartphone } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { authClient, getAuthErrorMessage } from "@/lib/auth-client";
import { showToast, useAuthStore } from "@/stores";
import { AccountSection } from "./AccountSection";

const queryKey = (userId: string | undefined) => ["auth-sessions", userId];

async function fetchSessions() {
	const [list, current] = await Promise.all([
		authClient.listSessions(),
		authClient.getSession({ fetchOptions: { method: "GET" } }),
	]);
	if (list.error) throw new Error(getAuthErrorMessage(list.error));
	return { currentToken: current.data?.session.token, sessions: list.data ?? [] };
}

export function SessionsSection() {
	const userId = useAuthStore(state => state.user?.id);
	const queryClient = useQueryClient();
	const query = useQuery({ queryFn: fetchSessions, queryKey: queryKey(userId) });
	const revoke = useMutation({
		mutationFn: async (action: { token: string } | "others") => {
			const result =
				action === "others"
					? await authClient.revokeOtherSessions()
					: await authClient.revokeSession({ token: action.token });
			if (result.error) throw new Error(getAuthErrorMessage(result.error));
		},
		onError: error => showToast(error.message, "negative"),
		onSuccess: async (_data, action) => {
			await queryClient.invalidateQueries({ queryKey: queryKey(userId) });
			showToast(action === "others" ? "Outras sessões encerradas" : "Sessão encerrada", "positive");
		},
	});

	const others = query.data?.sessions.filter(item => item.token !== query.data.currentToken) ?? [];

	return (
		<AccountSection description="Dispositivos com acesso à sua conta neste momento." title="Sessões">
			{query.isPending ? (
				<Skeleton className="h-24 w-full" />
			) : query.isError ? (
				<p role="alert">{query.error.message}</p>
			) : (
				<>
					<ul className="grid gap-2">
						{query.data.sessions.map(item => {
							const isCurrent = item.token === query.data.currentToken;
							return (
								<li
									className="border-border flex items-center gap-3 rounded-xl border p-3"
									key={item.id}
								>
									<LuMonitorSmartphone className="text-primary size-5 shrink-0" />
									<div className="min-w-0 flex-1">
										<p className="truncate text-sm font-medium">
											{item.userAgent || "Dispositivo desconhecido"}
										</p>
										<p className="text-muted-foreground text-xs">
											{isCurrent ? "Este dispositivo - " : ""}
											Iniciada em {new Date(item.createdAt).toLocaleString("pt-BR")}
										</p>
									</div>
									{!isCurrent && (
										<Button
											disabled={revoke.isPending}
											onClick={() => revoke.mutate({ token: item.token })}
											size="sm"
											variant="outline"
										>
											<LuLogOut />
											Encerrar
										</Button>
									)}
								</li>
							);
						})}
					</ul>
					{others.length > 0 && (
						<ActionGroup className="ml-auto">
							<Button
								disabled={revoke.isPending}
								onClick={() => revoke.mutate("others")}
								variant="outline"
							>
								Encerrar todas as outras
							</Button>
						</ActionGroup>
					)}
				</>
			)}
		</AccountSection>
	);
}
