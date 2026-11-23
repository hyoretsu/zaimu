import { LuPencil } from "react-icons/lu";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { NetworkFormDialog } from "./NetworkFormDialog";
import type { AdminNetwork } from "./types";

export function NetworkCatalogRow({ network }: { network: AdminNetwork }) {
	return (
		<article className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border p-4">
			<div className="min-w-0 flex-1 space-y-1">
				<h3 className="font-semibold break-words">{network.name}</h3>
				<p className="text-muted-foreground text-sm break-words">Versão {network.version}</p>
			</div>
			<ActionGroup>
				<NetworkFormDialog
					network={network}
					trigger={
						<Button aria-label={`Renomear ${network.name}`} size="icon-sm" variant="outline">
							<LuPencil />
						</Button>
					}
				/>
			</ActionGroup>
		</article>
	);
}
