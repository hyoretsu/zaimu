import { useEffect } from "react";
import { LuUsers } from "react-icons/lu";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useDataShares, useIncomingShares } from "@/hooks/use-data-shares";
import { cn } from "@/lib/utils";
import { setActiveViewScope, useActiveViewScope } from "@/lib/view-scope";
import type { ViewScope } from "@/stores/view-scope";

/** The data view selector and a reminder while other people's data is shown. */
export function SharingBar() {
	const shares = useDataShares();
	const incoming = useIncomingShares();
	const scope = useActiveViewScope();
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

	if (!incoming.length) return null;
	const activeOwner = incoming.find(share => `user:${share.ownerId}` === scope)?.ownerName;
	return (
		<section aria-label="Visão dos dados" className="flex items-center gap-3 px-4 pt-3 lg:px-8 lg:pt-4">
			<div className="flex max-w-full min-w-0 items-center gap-2 sm:w-72">
				<LuUsers
					aria-hidden
					className={cn(
						"size-4 shrink-0",
						scope === "own" ? "text-muted-foreground" : "text-primary",
					)}
				/>
				<CustomSelect
					className="min-w-0 flex-1 [&_button]:h-8 [&_button]:text-sm"
					hideLabel
					label="Visão dos dados"
					onValueChange={value => setActiveViewScope(value as ViewScope)}
					options={[
						{ label: "Só meus dados", value: "own" },
						{ label: "Meus e compartilhados", value: "all" },
						...incoming.map(share => ({
							label: `Meus e de ${share.ownerName}`,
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
					className="text-muted-foreground hidden min-w-0 flex-1 truncate text-xs md:block"
					role="status"
				>
					{activeOwner
						? `Inclui dados compartilhados por ${activeOwner}`
						: "Inclui dados compartilhados com você"}
					. Itens de outras pessoas mostram o nome do dono.
				</p>
			)}
		</section>
	);
}
