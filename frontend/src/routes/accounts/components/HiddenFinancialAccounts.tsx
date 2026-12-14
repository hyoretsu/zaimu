import { useId, useState } from "react";
import { LuChevronDown, LuChevronUp, LuEyeOff } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { FinancialAccount, FinancialInstitution } from "@/lib/api";
import { compareFinancialAccountsByTitle } from "@/lib/financial-account";
import { FinancialAccountCard } from "./FinancialAccountCard";

/** Collapsible glass section listing the hidden accounts, each with its institution's name. */
export function HiddenFinancialAccounts({
	accounts,
	institutions,
	onDelete,
	onToggleHidden,
	onUpdate,
	rewardAccounts,
}: {
	accounts: FinancialAccount[];
	institutions: FinancialInstitution[];
	onDelete: (account: FinancialAccount) => void | Promise<void>;
	onToggleHidden: (account: FinancialAccount) => void;
	onUpdate: Parameters<typeof FinancialAccountCard>[0]["onUpdate"];
	rewardAccounts: FinancialAccount[];
}) {
	const [expanded, setExpanded] = useState(false);
	const contentId = useId();
	if (!accounts.length) return null;
	const Chevron = expanded ? LuChevronUp : LuChevronDown;
	return (
		<Card className="gap-0 overflow-visible rounded-[22px] py-0" role="region" variant="glass">
			<Button
				aria-controls={contentId}
				aria-expanded={expanded}
				className="h-auto w-full justify-start gap-3 rounded-none border-0 px-[18px] py-4 text-left font-normal whitespace-normal text-[#f4f4f8] hover:bg-transparent"
				onClick={() => setExpanded(value => !value)}
				type="button"
				variant="ghost"
			>
				<span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] border border-white/10 bg-white/4 shadow-[inset_0_1px_0_rgba(255,255,255,.08)]">
					<LuEyeOff aria-hidden="true" className="size-4" />
				</span>
				<span className="min-w-0 flex-1">
					<span className="block text-[15px] font-bold">Contas escondidas</span>
					<span aria-live="polite" className="block text-[12.5px] text-[#8b8b9e]">
						{accounts.length} {accounts.length === 1 ? "conta" : "contas"}
					</span>
				</span>
				<span className="sr-only">{expanded ? "Minimizar" : "Expandir"}</span>
				<Chevron aria-hidden="true" className="size-[17px] text-[#a3a3b4]" />
			</Button>
			<div
				className="grid [animation:zgRise_.25s_ease_both] gap-3 px-4 pb-4 md:grid-cols-2 xl:grid-cols-3"
				hidden={!expanded}
				id={contentId}
			>
				{accounts.toSorted(compareFinancialAccountsByTitle).map(account => (
					<FinancialAccountCard
						account={account}
						institutionName={
							institutions.find(institution => institution.id === account.institutionId)
								?.name ?? "Sem instituição"
						}
						institutions={institutions}
						key={account.id}
						onDelete={() => onDelete(account)}
						onHide={() => onToggleHidden(account)}
						onUpdate={onUpdate}
						rewardAccounts={rewardAccounts}
					/>
				))}
			</div>
		</Card>
	);
}
