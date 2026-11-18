import { useIncomingShares } from "@/hooks/use-data-shares";
import { type FinancialAccountLabel, getFinancialAccountOptionLabel } from "@/lib/financial-account";
import { isForeign, type Ownable } from "./ownership";

/** Returns a labeler that appends the owner's name (`Nome — Dono`) to options of other people's records. */
export function useOwnerLabel() {
	const shares = useIncomingShares();
	return (label: string, row?: object | null) => {
		const ownable = (row ?? undefined) as Ownable | undefined;
		if (!isForeign(ownable)) return label;
		const name = shares.find(share => share.ownerId === ownable!.ownerId)?.ownerName ?? "Outra pessoa";
		return `${label} — ${name}`;
	};
}

/** Picker label for an account: `Nome — Dono` when the account belongs to someone who shares with the user. */
export function useAccountOptionLabel() {
	const ownerLabel = useOwnerLabel();
	return (account: FinancialAccountLabel & Ownable) =>
		ownerLabel(getFinancialAccountOptionLabel(account), account);
}
