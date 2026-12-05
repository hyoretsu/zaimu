import { defaultCardRules, type InstitutionCardRules } from "@zaimu/finance/institution-card-rules";
import { INSTITUTION_ACCOUNT_TYPE_OPTIONS, offeredAccountTypes } from "@/lib/account-types";
import { OPEN_START } from "@/routes/accounts/components/InstitutionYieldDialog/policy-selection";
import type {
	ExistingProfile,
	InstitutionFormSource,
	InstitutionFormState,
	InstitutionProposalBody,
	PolicyDraft,
} from "./types";

export const DEFAULT_PROFILE_NAME = "Padrão";

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every(item => b.includes(item));
const sameRules = (a: InstitutionCardRules | null | undefined, b: InstitutionCardRules | null | undefined) =>
	JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export const parseAliases = (aliases: string) =>
	aliases
		.split(",")
		.map(alias => alias.trim())
		.filter(Boolean);

/** Discovered by bank sync with only name and logo; completing it states the whole configuration. */
export const isReservedInstitution = (institution?: InstitutionFormSource) =>
	institution?.status === "RESERVED";

/** Types an institution can offer in the form (cash has no institution); a reserved one has none stated yet. */
const formAccountTypes = (institution?: InstitutionFormSource) =>
	institution?.accountTypes === null
		? []
		: offeredAccountTypes(institution).filter(type => type !== "CASH");

/** Stored invoice rule: reserved institutions keep `null` until someone chooses, the others default to `false`. */
const storedRule = (institution: InstitutionFormSource | undefined, value: boolean | null | undefined) =>
	value ?? (isReservedInstitution(institution) ? null : false);

export function initialFormState(institution?: InstitutionFormSource): InstitutionFormState {
	return {
		accountTypes: formAccountTypes(institution),
		aliases: (institution?.aliases ?? []).join(", "),
		closingInclusive: storedRule(institution, institution?.creditStatementClosingInclusive),
		countries: institution?.operatingCountryCodes ?? [],
		currency: institution?.currency ?? "",
		laterRefundPolicy: institution?.creditRefundLaterStatementPolicy ?? null,
		name: institution?.name ?? "",
		newProfiles: [],
		policies: [],
		profileRules: {},
		remainderOnFirst: storedRule(institution, institution?.creditInstallmentRemainderOnFirst),
		removedPolicies: [],
		rules: institution?.creditCardRules ?? defaultCardRules,
		sameRefundPolicy: institution?.creditRefundSameStatementPolicy ?? null,
	};
}

/** Maps a policy draft to the proposal policy entry; the profile is referenced by id or by new profile name. */
export function policyDraftBody(
	draft: PolicyDraft,
): NonNullable<InstitutionProposalBody["policies"]>[number] {
	const { policy } = draft;
	const { requestedEffectiveDate, yieldTaxIds } = policy;
	return {
		accountType: policy.accountType ?? undefined,
		countryCode: policy.countryCode ?? undefined,
		effectiveDate: (requestedEffectiveDate ?? policy.effectiveDate).slice(0, 10) || OPEN_START,
		effectiveUntil: policy.effectiveUntil ?? undefined,
		profileId: draft.profileId,
		profileName: draft.profileName,
		replacesEffectiveDate: policy.replacesEffectiveDate,
		rules: policy.rules.map(rule => ({ ...rule, upToBalance: rule.upToBalance ?? null })),
		yieldPeriod: policy.yieldPeriod,
		yieldTaxIds: yieldTaxIds ?? undefined,
		yieldTaxMode: policy.yieldTaxMode,
		yieldTaxModes: policy.yieldTaxModes,
		yieldTaxRate: policy.yieldTaxRate,
	};
}

/** Builds the minimal proposal: for an existing institution only fields that differ; for a new one everything filled. */
export function buildProposalBody(
	state: InstitutionFormState,
	institution: InstitutionFormSource | undefined,
	profiles: ExistingProfile[],
): InstitutionProposalBody {
	const body: InstitutionProposalBody = {};
	const name = state.name.trim();
	const aliases = parseAliases(state.aliases);
	if (!institution || name !== institution.name) body.name = name;
	if (institution ? !sameSet(aliases, institution.aliases ?? []) : aliases.length) body.aliases = aliases;
	if (
		institution
			? !sameSet(state.countries, institution.operatingCountryCodes ?? [])
			: state.countries.length
	)
		body.operatingCountryCodes = state.countries;
	const everyType = state.accountTypes.length === INSTITUTION_ACCOUNT_TYPE_OPTIONS.length;
	if (!sameSet(state.accountTypes, formAccountTypes(institution)))
		body.accountTypes = everyType
			? []
			: (state.accountTypes as NonNullable<InstitutionProposalBody["accountTypes"]>);
	if (state.currency !== (institution?.currency ?? "")) body.currency = state.currency || null;
	if (
		state.closingInclusive !== null &&
		state.closingInclusive !== storedRule(institution, institution?.creditStatementClosingInclusive)
	)
		body.creditStatementClosingInclusive = state.closingInclusive;
	if (
		state.remainderOnFirst !== null &&
		state.remainderOnFirst !== storedRule(institution, institution?.creditInstallmentRemainderOnFirst)
	)
		body.creditInstallmentRemainderOnFirst = state.remainderOnFirst;
	if (state.sameRefundPolicy !== (institution?.creditRefundSameStatementPolicy ?? null))
		body.creditRefundSameStatementPolicy = state.sameRefundPolicy;
	if (state.laterRefundPolicy !== (institution?.creditRefundLaterStatementPolicy ?? null))
		body.creditRefundLaterStatementPolicy = state.laterRefundPolicy;
	if (!sameRules(state.rules, institution?.creditCardRules ?? defaultCardRules))
		body.creditCardRules = state.rules;
	const profileEntries: NonNullable<InstitutionProposalBody["profiles"]> = [];
	for (const profile of profiles) {
		if (!(profile.id in state.profileRules)) continue;
		const rules = state.profileRules[profile.id];
		if (sameRules(rules, profile.creditCardRules)) continue;
		profileEntries.push({ creditCardRules: rules, id: profile.id, name: profile.name });
	}
	for (const profile of state.newProfiles) {
		const profileName = profile.name.trim();
		if (!profileName) continue;
		profileEntries.push({
			...(profile.rules ? { creditCardRules: profile.rules } : {}),
			name: profileName,
		});
	}
	if (profileEntries.length) body.profiles = profileEntries;
	if (state.policies.length) body.policies = state.policies.map(policyDraftBody);
	if (state.removedPolicies.length) body.removedPolicies = state.removedPolicies;
	// Completing a reserved institution publishes it: the proposal says so explicitly. Invoice rules only
	// matter with credit cards; without them they stay `null`, never inferred.
	if (isReservedInstitution(institution)) body.incomplete = false;
	return body;
}

/** Configuration a reserved institution must state before it is published. */
export function reservedCompletionProblem(state: InstitutionFormState) {
	if (!state.countries.length) return "Informe ao menos um país de operação.";
	if (!state.accountTypes.length) return "Marque ao menos um tipo de conta oferecido pela instituição.";
	if (
		state.accountTypes.includes("CREDIT_CARD") &&
		(state.closingInclusive === null || state.remainderOnFirst === null)
	)
		return "Escolha a data de fechamento da fatura e a divisão do resto das parcelas.";
	return "";
}

/** Names that would collide: new profile names must be unique among existing and new ones. */
export function duplicateProfileName(state: InstitutionFormState, profiles: ExistingProfile[]) {
	const seen = new Set(profiles.map(profile => profile.name.trim().toLowerCase()));
	for (const profile of state.newProfiles) {
		const name = profile.name.trim().toLowerCase();
		if (!name) continue;
		if (seen.has(name)) return profile.name.trim();
		seen.add(name);
	}
	return undefined;
}

/** Reason a card-rules value cannot be sent, shared by every scope. */
export function invalidCardRules(rules: InstitutionCardRules | null | undefined) {
	const reward = rules?.cashback;
	if (!reward) return false;
	return (
		!(reward.rate > 0) ||
		(reward.conversionPoints !== null &&
			(!(reward.conversionPoints > 0) || !(reward.conversionAmount! > 0))) ||
		(reward.yieldPeriod !== null &&
			(!(reward.yieldReferenceRate! > 0) || !(reward.yieldReferencePercentage! > 0)))
	);
}
