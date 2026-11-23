import { useIncomingShares } from "@/hooks/use-data-shares";
import { getFinancialAccountOptionLabel } from "@/lib/financial-account";
import { isForeign, type Ownable } from "./ownership";

/**
 * Returns a labeler for pickers. Other people's accounts and cards the user nicknamed already carry the
 * nickname in `label`; the rest get the owner's name appended (`Nome — Dono`).
 */
export function useOwnerLabel() {
	const shares = useIncomingShares();
	return (label: string, row?: object | null) => {
		const ownable = (row ?? undefined) as Ownable | undefined;
		if (!isForeign(ownable) || (row as { nickname?: string }).nickname) return label;
		const name = shares.find(share => share.ownerId === ownable.ownerId)?.ownerName ?? "Outra pessoa";
		return `${label} — ${name}`;
	};
}

/** Picker label for an account: its nickname, or `Nome — Dono` when the user set none. */
export function useAccountOptionLabel() {
	const ownerLabel = useOwnerLabel();
	return (account: Parameters<typeof getFinancialAccountOptionLabel>[0] & Ownable) =>
		ownerLabel(getFinancialAccountOptionLabel(account), account);
}
