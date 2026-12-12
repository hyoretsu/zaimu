import type { DataAccess } from "@/components/sharing/OwnerBadge";
import type { FinancialAccount, FinancialInstitution } from "@/lib/api";
import type { MoneyPosition } from "@/lib/consolidated-money";

/** What the card, the phone row and the accounts dialog of one institution group all show. */
export interface InstitutionGroupSummary {
	accounts: FinancialAccount[];
	balances: MoneyPosition[];
	institution: FinancialInstitution | null;
	/** Owner of a group shared with the user, with the access granted; null for the user's own accounts. */
	sharedOwner: { access: DataAccess; ownerId: string; stripe: string } | null;
	title: string;
}
