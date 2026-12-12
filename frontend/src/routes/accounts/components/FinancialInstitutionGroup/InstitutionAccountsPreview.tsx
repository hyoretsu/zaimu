import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import type { FinancialAccount } from "@/lib/api";
import {
	getFinancialAccountMoneyPositions,
	getFinancialAccountTitle,
	isPointsAccount,
} from "@/lib/financial-account";
import { accountTypeIcons } from "../account-type-icons";

const PREVIEW_COUNT = 3;
const points = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });

/** First accounts of an institution with their balances, and how many more it holds. */
export function InstitutionAccountsPreview({ accounts }: { accounts: FinancialAccount[] }) {
	const more = accounts.length - PREVIEW_COUNT;
	return (
		<ul className="m-0 flex list-none flex-col rounded-2xl border border-white/6 bg-black/16 p-0">
			{accounts.slice(0, PREVIEW_COUNT).map(account => {
				const Icon = accountTypeIcons[account.type];
				return (
					<li
						className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 border-white/5 px-3 py-[9px] not-first:border-t"
						key={account.id}
					>
						<Icon aria-hidden="true" className="size-[15px] text-[#c4c4d2]" />
						<span className="truncate text-[13px] text-[#e4e4ee]">
							{getFinancialAccountTitle(account)}
						</span>
						<span className="text-[13px] font-semibold whitespace-nowrap text-[#c4c4d2] tabular-nums">
							{isPointsAccount(account) ? (
								`${points.format(account.pointsBalance ?? 0)} pts`
							) : (
								<PreferredMoneyAmount
									highlightNegative
									values={getFinancialAccountMoneyPositions(account)}
								/>
							)}
						</span>
					</li>
				);
			})}
			{more > 0 ? (
				<li className="border-t border-white/6 px-3 py-2 text-xs text-[#8b8b9e]">
					+{more} {more === 1 ? "conta" : "contas"}
				</li>
			) : null}
		</ul>
	);
}
