import { z } from "zod";
import type { FinancialAccount, FinancialInstitution } from "@/lib/api";
import { getFinancialAccountTitle } from "@/lib/financial-account";
import { type ViewParameter, viewString } from "@/lib/view-state";

/** Account types offered as filter chips, in display order. */
export const filterableAccountTypes = [
	"CHECKING",
	"SAVINGS",
	"INVESTMENT",
	"CRYPTO",
	"REWARDS",
	"CASH",
] as const;

export type FilterableAccountType = (typeof filterableAccountTypes)[number];

export interface AccountFilters {
	search: string;
	type: "all" | FilterableAccountType;
}

export const initialAccountFilters: AccountFilters = { search: "", type: "all" };

export const accountFiltersSchema = z.object({
	search: viewString,
	type: z.enum(["all", ...filterableAccountTypes]),
});

export const accountFilterParameters: ViewParameter[] = [
	{ parameter: "accountSearch", path: "search" },
	{ parameter: "accountType", path: "type" },
];

export interface InstitutionGroup {
	accounts: FinancialAccount[];
	institution: FinancialInstitution | null;
	key: string;
}

/** Lowercase without diacritics, so "itau" finds "Itaú". */
export function normalizeSearch(value: string) {
	return value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase()
		.trim();
}

/**
 * Institutions with at least one account of the chosen type whose title (or the institution's name) contains the
 * search. Matching groups are returned whole: the card always summarizes every account of the institution.
 */
export function filterInstitutionGroups(groups: InstitutionGroup[], filters: AccountFilters) {
	const query = normalizeSearch(filters.search);
	if (!query && filters.type === "all") return groups;
	return groups.filter(group => {
		const institutionHit = Boolean(
			query && group.institution && normalizeSearch(group.institution.name).includes(query),
		);
		return group.accounts.some(
			account =>
				(filters.type === "all" || account.type === filters.type) &&
				(!query ||
					institutionHit ||
					normalizeSearch(getFinancialAccountTitle(account)).includes(query)),
		);
	});
}

/** How many accounts of each filterable type exist, skipping absent types. */
export function countAccountTypes(accounts: FinancialAccount[]) {
	const counts = new Map<FilterableAccountType, number>();
	for (const account of accounts)
		if ((filterableAccountTypes as readonly string[]).includes(account.type)) {
			const type = account.type as FilterableAccountType;
			counts.set(type, (counts.get(type) ?? 0) + 1);
		}
	return filterableAccountTypes.flatMap(type =>
		counts.has(type) ? [{ count: counts.get(type)!, type }] : [],
	);
}

/** Items of one page, with the page clamped to the available range. */
export function paginate<T>(items: T[], page: number, pageSize: number) {
	const pages = Math.max(1, Math.ceil(items.length / pageSize));
	const current = Math.min(Math.max(1, page), pages);
	return {
		current,
		first: items.length ? (current - 1) * pageSize + 1 : 0,
		items: items.slice((current - 1) * pageSize, current * pageSize),
		last: Math.min(current * pageSize, items.length),
		pages,
	};
}
