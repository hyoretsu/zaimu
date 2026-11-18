import { useIncomingShares } from "@/hooks/use-data-shares";

/** Display name of a data owner who shares with the signed-in user. */
export function useOwnerName(ownerId: string) {
	const shares = useIncomingShares();
	return shares.find(share => share.ownerId === ownerId)?.ownerName ?? "Outra pessoa";
}
