import { LuLandmark, LuWallet } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { MoneyValue } from "@/components/ui/MoneyValue";
import type { FinancialAccount } from "@/lib/api";
import { getFinancialAccountMoneyPositions } from "@/lib/financial-account";
import { accountsTileAurora } from "./accounts-styles";
import { AccountsOwnerTotal } from "./AccountsOwnerTotal";
import { AccountsSummaryTile } from "./AccountsSummaryTile";

const headline = "m-0 text-2xl font-extrabold tracking-[-0.03em] text-white tabular-nums sm:text-4xl";

/** Total balance and account count of the user's own accounts, plus one line per sharing owner in the view. */
export function AccountsSummary({
	error,
	ownAccounts,
	pending,
	sharedSummaries,
}: {
	error: boolean;
	ownAccounts: FinancialAccount[];
	pending: boolean;
	sharedSummaries: Array<{ items: FinancialAccount[]; ownerId: string }>;
}) {
	return (
		<section className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-[1.6fr_1fr]">
			<AccountsSummaryTile
				aurora={accountsTileAurora.total}
				icon={<LuWallet aria-hidden="true" />}
				label="Saldo total"
			>
				{pending ? (
					<MoneyValue className="h-7 w-3/5 bg-white/15 sm:h-9" loading />
				) : error ? (
					<p className="m-0 text-sm text-[#fecdd3]">Indisponível</p>
				) : (
					<MoneyValue className={headline}>
						<PreferredMoneyAmount
							values={ownAccounts.flatMap(getFinancialAccountMoneyPositions)}
						/>
					</MoneyValue>
				)}
				{sharedSummaries.map(({ items, ownerId }) => (
					<AccountsOwnerTotal color="#ffd866" key={ownerId} ownerId={ownerId}>
						<PreferredMoneyAmount values={items.flatMap(getFinancialAccountMoneyPositions)} />
					</AccountsOwnerTotal>
				))}
			</AccountsSummaryTile>
			<AccountsSummaryTile
				aurora={accountsTileAurora.count}
				icon={<LuLandmark aria-hidden="true" />}
				label="Contas cadastradas"
			>
				{pending ? (
					<MoneyValue className="h-7 w-14 bg-white/15 sm:h-9 sm:w-16" loading />
				) : (
					<p className={headline}>{ownAccounts.length}</p>
				)}
				{sharedSummaries.map(({ items, ownerId }) => (
					<AccountsOwnerTotal color="oklch(0.76 0.17 285)" key={ownerId} ownerId={ownerId}>
						{items.length}
					</AccountsOwnerTotal>
				))}
			</AccountsSummaryTile>
		</section>
	);
}
