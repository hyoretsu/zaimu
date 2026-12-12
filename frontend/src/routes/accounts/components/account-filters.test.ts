import { describe, expect, it } from "bun:test";
import type { FinancialAccount, FinancialInstitution } from "@/lib/api";
import {
	countAccountTypes,
	filterInstitutionGroups,
	type InstitutionGroup,
	paginate,
} from "./account-filters";

const account = (id: string, type: FinancialAccount["type"], name: string | null = null) =>
	({ id, name, type }) as FinancialAccount;
const institution = (name: string) => ({ id: name, name }) as FinancialInstitution;

const groups: InstitutionGroup[] = [
	{
		accounts: [account("a", "CHECKING"), account("b", "SAVINGS", "Caixinha reserva")],
		institution: institution("Itaú"),
		key: "itau",
	},
	{
		accounts: [account("c", "CRYPTO", "Carteira spot")],
		institution: institution("Binance"),
		key: "binance",
	},
	{ accounts: [account("d", "CASH", "Carteira")], institution: null, key: "unassigned" },
];

describe("account filters", () => {
	it("returns every group without filters", () => {
		expect(filterInstitutionGroups(groups, { search: "", type: "all" })).toBe(groups);
	});

	it("matches institution names ignoring accents and case", () => {
		expect(
			filterInstitutionGroups(groups, { search: "ITAU", type: "all" }).map(group => group.key),
		).toEqual(["itau"]);
	});

	it("matches account titles and keeps the whole group", () => {
		const [match] = filterInstitutionGroups(groups, { search: "reserva", type: "all" });
		expect(match?.key).toBe("itau");
		expect(match?.accounts).toHaveLength(2);
		expect(
			filterInstitutionGroups(groups, { search: "carteira", type: "all" }).map(group => group.key),
		).toEqual(["binance", "unassigned"]);
	});

	it("combines the search with the account type", () => {
		expect(
			filterInstitutionGroups(groups, { search: "carteira", type: "CASH" }).map(group => group.key),
		).toEqual(["unassigned"]);
		expect(filterInstitutionGroups(groups, { search: "itau", type: "CRYPTO" })).toEqual([]);
	});

	it("counts only the types present, in display order", () => {
		expect(countAccountTypes(groups.flatMap(group => group.accounts))).toEqual([
			{ count: 1, type: "CHECKING" },
			{ count: 1, type: "SAVINGS" },
			{ count: 1, type: "CRYPTO" },
			{ count: 1, type: "CASH" },
		]);
	});

	it("clamps the page and reports the visible range", () => {
		const items = Array.from({ length: 7 }, (_, index) => index);
		expect(paginate(items, 2, 6)).toEqual({ current: 2, first: 7, items: [6], last: 7, pages: 2 });
		expect(paginate(items, 9, 6).current).toBe(2);
		expect(paginate([], 1, 6)).toEqual({ current: 1, first: 0, items: [], last: 0, pages: 1 });
	});
});
