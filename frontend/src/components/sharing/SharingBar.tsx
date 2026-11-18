import { Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { LuUsers } from "react-icons/lu";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useDataShares, useIncomingShares } from "@/hooks/use-data-shares";
import { setActiveViewScope, useActiveViewScope } from "@/lib/view-scope";
import { useAuthStore } from "@/stores/auth";
import type { ViewScope } from "@/stores/view-scope";

/** Pending invites, the data view selector and a reminder while other people's data is shown. */
export function SharingBar() {
	const userId = useAuthStore(state => state.user?.id);
	const shares = useDataShares();
	const incoming = useIncomingShares();
	const scope = useActiveViewScope();
	const pending =
		shares.data?.filter(share => share.recipientId === userId && share.status === "PENDING") ?? [];
	// A revoked share must not keep the user on a view that no longer exists.
	const stale =
		shares.isSuccess &&
		scope !== "own" &&
		scope !== "all" &&
		!incoming.some(share => `user:${share.ownerId}` === scope);
	const noneLeft = shares.isSuccess && incoming.length === 0 && scope !== "own";
	useEffect(() => {
		if (noneLeft) setActiveViewScope("own");
		else if (stale) setActiveViewScope("all");
	}, [noneLeft, stale]);

	if (!pending.length && !incoming.length) return null;
	const activeOwner = incoming.find(share => `user:${share.ownerId}` === scope)?.ownerName;
	return (
		<div className="grid gap-3 px-4 pt-4 lg:px-8">
			{pending.length > 0 && (
				<aside
					aria-label="Convites de compartilhamento"
					className="border-primary/30 bg-primary/10 rounded-xl border p-3 text-sm"
				>
					<Link
						className="text-primary cursor-pointer font-semibold underline"
						to="/settings/sharing"
					>
						Você tem {pending.length}{" "}
						{pending.length === 1
							? "convite de compartilhamento pendente"
							: "convites de compartilhamento pendentes"}
						. Revisar.
					</Link>
				</aside>
			)}
			{incoming.length > 0 && (
				<section aria-label="Visão dos dados" className="flex flex-wrap items-center gap-x-4 gap-y-2">
					<div className="w-full sm:w-80">
						<CustomSelect
							label="Visão dos dados"
							onValueChange={value => setActiveViewScope(value as ViewScope)}
							options={[
								{ label: "Meus dados", value: "own" },
								{ label: "Meus dados e compartilhados", value: "all" },
								...incoming.map(share => ({
									label: `Meus dados e de ${share.ownerName}`,
									value: `user:${share.ownerId}`,
								})),
							]}
							placeholder="Escolha a visão"
							sortOptions={false}
							value={scope}
						/>
					</div>
					{scope !== "own" && (
						<p
							className="text-muted-foreground flex min-w-0 flex-1 basis-64 items-center gap-2 text-xs"
							role="status"
						>
							<LuUsers aria-hidden className="size-4 shrink-0" />
							{activeOwner
								? `Exibindo também os dados compartilhados por ${activeOwner}.`
								: "Exibindo também os dados compartilhados com você."}{" "}
							Itens de outras pessoas têm uma etiqueta com o nome do dono.
						</p>
					)}
				</section>
			)}
		</div>
	);
}
