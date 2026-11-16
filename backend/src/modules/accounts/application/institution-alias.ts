import { HttpException } from "~/shared/errors";

interface AliasableInstitution {
	name: string;
	aliases?: string[] | null;
}

/**
 * Validates the alias a user picked for an institution. Aliases are only a per-account display
 * name: the institution record stays shared, so the alias must be one the catalog already lists.
 */
export function resolveInstitutionAlias(
	institution: AliasableInstitution | null,
	alias: string | null | undefined,
): string | null {
	const wanted = alias?.trim();
	if (!institution || !wanted) return null;
	if (wanted.toLocaleLowerCase("pt-BR") === institution.name.toLocaleLowerCase("pt-BR")) return null;
	const match = (institution.aliases ?? []).find(
		item => item.toLocaleLowerCase("pt-BR") === wanted.toLocaleLowerCase("pt-BR"),
	);
	if (!match) throw new HttpException("Apelido não cadastrado para esta instituição", 400);
	return match;
}

/** Presents the institution under the alias the account's owner chose. */
export function withInstitutionAlias<T extends AliasableInstitution>(
	institution: T | null,
	alias: string | null | undefined,
) {
	if (!institution) return null;
	return alias ? { ...institution, canonicalName: institution.name, name: alias } : institution;
}
