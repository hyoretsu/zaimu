import { useEffect } from "react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useDataShares, useIncomingShares } from "@/hooks/use-data-shares";
import { setActiveViewScope, useOverviewViewScope } from "@/lib/view-scope";
import type { ViewScope } from "@/stores/view-scope";

/** Overview-only view picker: own data, own plus everything shared, or own plus one owner. */
export function DataViewSelect() {
	const shares = useDataShares();
	const incoming = useIncomingShares();
	const scope = useOverviewViewScope();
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
	return (
		<CustomSelect
			label="Visão dos dados"
			onValueChange={value => setActiveViewScope(value as ViewScope)}
			options={[
				{ label: "Meus", value: "own" },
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
	);
}
