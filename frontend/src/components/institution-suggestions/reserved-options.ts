import type { FinancialInstitution, ReservedInstitution } from "@/lib/api";
import { normalizeInstitutionName } from "@/lib/financial-institution";

/** Reserved institutions show in suggestion selects marked as incomplete, searchable by every known name. */
export function reservedInstitutionOption(institution: ReservedInstitution) {
	return {
		keywords: [...institution.aliases, ...institution.providerNames],
		label: `${institution.name} (Incompleta)`,
		value: institution.id,
	};
}

export type ExistingInstitutionMatch =
	| { institution: FinancialInstitution; kind: "approved" }
	| { institution: ReservedInstitution; kind: "reserved" };

/** Finds an approved or reserved institution already known by the typed name, alias or provider name. */
export function findExistingInstitution(
	name: string,
	approved: FinancialInstitution[],
	reserved: ReservedInstitution[],
): ExistingInstitutionMatch | undefined {
	const typed = normalizeInstitutionName(name);
	if (!typed) return undefined;
	const matches = (names: (string | null | undefined)[]) =>
		names.some(item => !!item && normalizeInstitutionName(item) === typed);
	const found = approved.find(item => matches([item.name, item.canonicalName, ...(item.aliases ?? [])]));
	if (found) return { institution: found, kind: "approved" };
	const reservedMatch = reserved.find(item => matches([item.name, ...item.aliases, ...item.providerNames]));
	return reservedMatch ? { institution: reservedMatch, kind: "reserved" } : undefined;
}
