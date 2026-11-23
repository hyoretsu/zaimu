import { useAccountNicknames } from "@/hooks/use-account-nicknames";
import { useIncomingShares } from "@/hooks/use-data-shares";
import { type FinancialAccountLabel, getFinancialAccountOptionLabel } from "@/lib/financial-account";
import { isForeign, type Ownable } from "./ownership";

type Identified = Ownable & {
	financialAccountId?: string;
	id?: string;
	type?: FinancialAccountLabel["type"];
};

/** Financial account behind an account (its own id) or a credit card (`financialAccountId`). */
const accountIdOf = (row: Identified) => row.financialAccountId ?? (row.type ? row.id : undefined);

/**
 * Returns a labeler for pickers. Other people's accounts and cards show the user's private nickname
 * as `Conta Apelido`/`Cartão Apelido`, falling back to the owner's name (`Nome — Dono`).
 */
export function useOwnerLabel() {
	const shares = useIncomingShares();
	const nicknames = useAccountNicknames();
	return (label: string, row?: object | null) => {
		const ownable = (row ?? undefined) as Identified | undefined;
		if (!isForeign(ownable)) return label;
		const foreign: Identified = ownable;
		const accountId = accountIdOf(foreign);
		const nickname = accountId ? nicknames.get(accountId) : undefined;
		if (nickname) {
			if (foreign.financialAccountId) return `Cartão ${nickname}`;
			return getFinancialAccountOptionLabel({ name: nickname, type: foreign.type ?? "CHECKING" });
		}
		const name = shares.find(share => share.ownerId === ownable!.ownerId)?.ownerName ?? "Outra pessoa";
		return `${label} — ${name}`;
	};
}

/** Picker label for an account: `Conta Apelido`, or `Nome — Dono` when the user set no nickname. */
export function useAccountOptionLabel() {
	const ownerLabel = useOwnerLabel();
	return (account: FinancialAccountLabel & Ownable) =>
		ownerLabel(getFinancialAccountOptionLabel(account), account);
}
