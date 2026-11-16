import type { FinancialAccount, FinancialInstitution } from "./api";

export function normalizeInstitutionName(input: string) {
	return input.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("pt-BR");
}

export function getFinancialInstitutions(accounts: FinancialAccount[]): FinancialInstitution[] {
	const institutions = new Map<string, FinancialInstitution>();
	for (const account of accounts) {
		if (account.institution) institutions.set(account.institution.id, account.institution);
	}
	return [...institutions.values()].sort((left, right) => left.name.localeCompare(right.name, "pt-BR"));
}

export function institutionOption(institution: FinancialInstitution) {
	return { keywords: institution.aliases ?? [], label: institution.name, value: institution.id };
}

const ALIAS_SEPARATOR = "::";

interface InstitutionChoice {
	alias?: string | null;
	institutionId?: string;
}

export function institutionChoiceValue({ alias, institutionId }: InstitutionChoice) {
	if (!institutionId) return undefined;
	return alias ? `${institutionId}${ALIAS_SEPARATOR}${alias}` : institutionId;
}

export function parseInstitutionChoice(value: string): Required<InstitutionChoice> {
	const at = value.indexOf(ALIAS_SEPARATOR);
	if (at < 0) return { alias: null, institutionId: value };
	return { alias: value.slice(at + ALIAS_SEPARATOR.length), institutionId: value.slice(0, at) };
}

/**
 * Each alias is offered as its own institution choice backed by the same record, so a user can hold
 * both "Bradesco" and "Amazon" without duplicating institutions.
 */
export function institutionChoiceOptions(institutions: FinancialInstitution[]) {
	return institutions.flatMap(institution => {
		const canonicalName = institution.canonicalName ?? institution.name;
		return [
			{ label: canonicalName, value: institution.id },
			...(institution.aliases ?? []).map(alias => ({
				keywords: [canonicalName],
				label: alias,
				value: institutionChoiceValue({ alias, institutionId: institution.id }) as string,
			})),
		];
	});
}
