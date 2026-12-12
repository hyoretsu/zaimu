import type { ReactNode } from "react";
import { LuList, LuReceiptText } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { OwnerBadge } from "@/components/sharing";
import { cn } from "@/lib/utils";
import { accountsAccentButton, accountsChip, accountsGlassCard } from "../accounts-styles";
import { InstitutionAccountsPreview } from "./InstitutionAccountsPreview";
import { InstitutionBrandTile } from "./InstitutionBrandTile";
import type { InstitutionGroupSummary } from "./types";

/** Desktop card of an institution: brand, account count, total, first accounts and its actions. */
export function InstitutionGroupCard({
	actions,
	create,
	group,
	onOpen,
	single,
}: {
	actions: ReactNode;
	create: ReactNode;
	group: InstitutionGroupSummary;
	onOpen: () => void;
	/** One account with a statement: the open button goes straight to it. */
	single: boolean;
}) {
	const { accounts, balances, institution, sharedOwner, title } = group;
	const OpenIcon = single ? LuReceiptText : LuList;
	return (
		<article
			className={cn(
				accountsGlassCard,
				"relative flex min-w-0 flex-col gap-4 rounded-[24px] p-5 transition hover:-translate-y-0.5 hover:border-white/16",
				sharedOwner && `border-l-[3px] ${sharedOwner.stripe}`,
			)}
		>
			<div className="flex items-start gap-3">
				<InstitutionBrandTile institution={institution} size={46} />
				<div className="flex min-w-0 flex-1 flex-col gap-1.5">
					<h2 className="m-0 truncate text-[17px] font-extrabold tracking-[-0.01em] text-[#f4f4f8]">
						{title}
					</h2>
					<div className="flex flex-wrap gap-[5px]">
						<span className={accountsChip}>
							{accounts.length} {accounts.length === 1 ? "conta" : "contas"}
						</span>
						{sharedOwner ? (
							<OwnerBadge
								access={sharedOwner.access}
								className="h-6 rounded-full text-[11.5px]"
								ownerId={sharedOwner.ownerId}
							/>
						) : null}
					</div>
				</div>
				{actions ? <div className="relative flex shrink-0 gap-1.5">{actions}</div> : null}
			</div>
			<div className="flex flex-col gap-[3px]">
				<p className="m-0 text-xs text-[#8b8b9e]">Saldos</p>
				<p className="m-0 text-[27px] font-extrabold tracking-[-0.03em] text-[#f4f4f8] tabular-nums">
					<PreferredMoneyAmount highlightNegative values={balances} />
				</p>
			</div>
			<InstitutionAccountsPreview accounts={accounts} />
			<div className={cn("mt-auto grid gap-2", create ? "grid-cols-2" : "grid-cols-1")}>
				{create}
				<button className={accountsAccentButton} onClick={onOpen} type="button">
					<OpenIcon aria-hidden="true" />
					{single ? "Ver conta" : "Ver contas"}
				</button>
			</div>
		</article>
	);
}
