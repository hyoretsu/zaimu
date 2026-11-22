import { useIncomingShares } from "@/hooks/use-data-shares";
import { ownerAccent } from "./owner-colors";
import { isForeign, type Ownable } from "./ownership";

/** Returns a resolver for the accent the viewer sees on each owner's records. */
export function useOwnerAccent() {
	const shares = useIncomingShares();
	return (ownerId: string) =>
		ownerAccent(ownerId, shares.find(share => share.ownerId === ownerId)?.recipientColor);
}

/** Returns a resolver for the coloured left border of other people's records; empty for own records. */
export function useOwnerStripe() {
	const accent = useOwnerAccent();
	return (row?: Ownable | null) =>
		row && isForeign(row) ? `border-l-4 ${accent(row.ownerId).stripe}` : "";
}
