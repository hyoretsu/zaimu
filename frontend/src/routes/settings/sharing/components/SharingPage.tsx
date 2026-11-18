import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LuUsers } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { useDataShares } from "@/hooks/use-data-shares";
import { useAuthStore } from "@/stores/auth";
import { ShareCard } from "./ShareCard";
import { ShareDialog } from "./ShareDialog";

export function SharingPage() {
	const authenticated = useAuthStore(state => state.isAuthenticated);
	const userId = useAuthStore(state => state.user?.id);
	const shares = useDataShares();
	const [inviting, setInviting] = useState(false);
	const header = (
		<PageHeader
			backTo="/settings"
			description="Escolha quem pode ver (ou editar) suas contas, cartões, transações, orçamentos e empréstimos. Você pode encerrar a qualquer momento."
			title="Compartilhamento"
		/>
	);
	if (!authenticated)
		return (
			<div className="mx-auto w-full max-w-3xl space-y-6 p-4 lg:py-10">
				{header}
				<p>Entre em sua conta Zaimu para compartilhar dados com outras pessoas.</p>
				<ActionGroup>
					<Button asChild>
						<Link to="/auth">Entrar</Link>
					</Button>
				</ActionGroup>
			</div>
		);
	const sent = (shares.data ?? []).filter(share => share.ownerId === userId);
	const received = (shares.data ?? []).filter(share => share.recipientId === userId);
	return (
		<div className="mx-auto w-full max-w-3xl space-y-8 p-4 lg:py-10">
			{header}
			<ActionGroup>
				<Button onClick={() => setInviting(true)}>
					<LuUsers /> Compartilhar com alguém
				</Button>
			</ActionGroup>
			{inviting && <ShareDialog onOpenChange={setInviting} open={inviting} />}
			{shares.isPending ? (
				<Skeleton className="h-40 w-full" />
			) : shares.isError ? (
				<div role="alert">
					<p>Não foi possível carregar os compartilhamentos.</p>
					<Button onClick={() => void shares.refetch()} variant="outline">
						Tentar novamente
					</Button>
				</div>
			) : (
				<>
					<section aria-labelledby="shared-with-me" className="space-y-3">
						<h2 className="text-lg font-bold" id="shared-with-me">
							Compartilhados comigo
						</h2>
						{received.length ? (
							<ul className="grid gap-3">
								{received.map(share => (
									<ShareCard direction="in" key={share.id} share={share} />
								))}
							</ul>
						) : (
							<p className="text-muted-foreground text-sm">
								Ninguém compartilhou dados com você.
							</p>
						)}
					</section>
					<section aria-labelledby="shared-by-me" className="space-y-3">
						<h2 className="text-lg font-bold" id="shared-by-me">
							Compartilhados por mim
						</h2>
						{sent.length ? (
							<ul className="grid gap-3">
								{sent.map(share => (
									<ShareCard direction="out" key={share.id} share={share} />
								))}
							</ul>
						) : (
							<EmptyState
								description="Convide alguém pelo e-mail para ver ou ajudar a cuidar das suas finanças."
								icon={<LuUsers className="size-6" />}
								title="Você ainda não compartilha nada"
							/>
						)}
					</section>
				</>
			)}
		</div>
	);
}
