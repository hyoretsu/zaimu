import { roundMoney } from "@zaimu/finance/money";
import { dateKey } from "./dashboard-calculations";
import type { loadDashboardData } from "./load-dashboard-data";

/** Native records remain independently available when consolidation is unavailable. */
export function nativeDashboardBooks(
	loaded: Awaited<ReturnType<typeof loadDashboardData>>,
	at: Date,
	balances?: Map<string, number>,
	fallbackCurrency = "BRL",
) {
	const asOf = dateKey(at);
	const accounts = loaded.accounts
		.filter(account => !["CREDIT_CARD", "REWARDS"].includes(account.type))
		.map(account => ({
			access: account.access ?? "OWNER",
			balance:
				balances?.get(account.id) ??
				(loaded.balanceRows.some(row => row.accountId === account.id && row.assetCode)
					? null
					: Number(
							loaded.balanceRows
								.filter(row => row.accountId === account.id && row.date <= asOf)
								.toSorted((a, b) => b.date.localeCompare(a.date))[0]?.balance ?? 0,
						)),
			currency: account.currency ?? fallbackCurrency,
			id: account.id,
			institutionLogoUrl: account.institutionLogoUrl ?? null,
			institutionName: account.institutionName,
			name: account.name,
			ownerId: account.ownerId ?? "",
			type: account.type,
		}));
	const creditCards = loaded.cards.map(card => {
		const statements = loaded.statements.filter(statement => statement.creditCardId === card.id);
		const denomination = card.currency ?? "BRL";
		const used = roundMoney(
			statements.reduce((sum, row) => sum + Number(row.balanceAmount), 0),
			denomination,
		);
		return {
			access: card.access ?? "OWNER",
			availableLimit: Math.max(0, Number(card.creditLimit) - used),
			currency: denomination,
			id: card.id,
			institutionLogoUrl: card.institutionLogoUrl ?? null,
			institutionName: card.institutionName,
			name: card.name,
			ownerId: card.ownerId ?? "",
		};
	});
	return { accounts, creditCards, nativeAsOf: asOf };
}
