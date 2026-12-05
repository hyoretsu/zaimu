import type { InstitutionRefundPolicy } from "@zaimu/finance/credit-refund";
import type { InstitutionCardRules } from "@zaimu/finance/institution-card-rules";
import type { FinancialInstitutionYieldPolicy, PostFinancialInstitutionsBodyJson } from "@/lib/api";

export type InstitutionFormMode = "admin" | "suggest";

/** Body shared by the user and admin create/edit endpoints; only changed fields are sent. */
export type InstitutionProposalBody = PostFinancialInstitutionsBodyJson;

/** The catalog entry being edited (the admin catalog row or the user-visible institution). */
export interface InstitutionFormSource {
	accountTypes?: string[];
	aliases?: string[];
	creditCardRules?: InstitutionCardRules | null;
	creditInstallmentRemainderOnFirst?: boolean;
	creditRefundLaterStatementPolicy?: InstitutionRefundPolicy | null;
	creditRefundSameStatementPolicy?: InstitutionRefundPolicy | null;
	creditStatementClosingInclusive?: boolean;
	currency?: string | null;
	id: string;
	name: string;
	operatingCountryCodes?: string[];
}

export interface ExistingProfile {
	creditCardRules: InstitutionCardRules | null;
	id: string;
	isDefault: boolean;
	name: string;
}

export interface NewProfileDraft {
	key: string;
	name: string;
	/** `null` means the profile inherits the institution rules. */
	rules: InstitutionCardRules | null;
}

/** A yield policy accumulated in the form; targets an existing profile by id or a new one by name. */
export interface PolicyDraft {
	key: string;
	policy: FinancialInstitutionYieldPolicy;
	profileId?: string;
	profileName?: string;
}

/** An approved policy period the proposal removes; matches the backend by profile, scope and start date. */
export interface PolicyRemoval {
	accountType?: NonNullable<InstitutionProposalBody["removedPolicies"]>[number]["accountType"];
	countryCode?: string;
	effectiveDate: string;
	profileId: string;
}

export interface InstitutionFormState {
	/** Offered types; every type selected is stored as an empty list (no restriction). */
	accountTypes: string[];
	aliases: string;
	closingInclusive: boolean;
	countries: string[];
	currency: string;
	/** Refund default for a credit on a later invoice than the purchase; `null` means none. */
	laterRefundPolicy: InstitutionRefundPolicy | null;
	name: string;
	newProfiles: NewProfileDraft[];
	policies: PolicyDraft[];
	/** Rules edited for existing profiles; `null` removes the profile's own rules. */
	profileRules: Record<string, InstitutionCardRules | null>;
	remainderOnFirst: boolean;
	removedPolicies: PolicyRemoval[];
	rules: InstitutionCardRules;
	/** Refund default for a credit on the purchase's own invoice; `null` means none. */
	sameRefundPolicy: InstitutionRefundPolicy | null;
}

/** Draft kept for recovery when a background submission fails. */
export interface InstitutionFormDraft {
	institution?: InstitutionFormSource;
	state: InstitutionFormState;
}
