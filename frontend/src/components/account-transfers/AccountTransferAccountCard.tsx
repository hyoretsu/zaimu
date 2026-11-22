import {
	LuBanknote,
	LuCreditCard,
	LuEyeOff,
	LuLandmark,
	LuPiggyBank,
	LuSparkles,
	LuWallet,
} from "react-icons/lu";
import { AppBadge } from "@/components/ui/AppBadge";
import { getFinancialAccountTypeLabel } from "@/lib/financial-account";

const accountIcons = {
	CASH: LuBanknote,
	CHECKING: LuLandmark,
	CREDIT_CARD: LuCreditCard,
	INVESTMENT: LuWallet,
	REWARDS: LuSparkles,
	SAVINGS: LuPiggyBank,
} as const;

export function AccountTransferAccountCard({
	account,
}: {
	account: { destinationName: string; institutionName?: string | null; isHidden?: boolean; type: string };
}) {
	const type = account.type as Parameters<typeof getFinancialAccountTypeLabel>[0];
	const Icon = accountIcons[type as keyof typeof accountIcons] ?? LuWallet;
	const typeLabel = getFinancialAccountTypeLabel(type);
	return (
		<article className="bg-card flex items-start gap-3 rounded-2xl border p-4">
			<span className="bg-primary/10 text-primary flex size-11 shrink-0 items-center justify-center rounded-2xl">
				<Icon className="size-5" />
			</span>
			<div className="min-w-0">
				<h3 className="flex items-center gap-1.5 text-base leading-snug font-bold break-words">
					{account.destinationName}
					{account.isHidden ? (
						<LuEyeOff
							aria-label="Escondida"
							className="text-muted-foreground size-4"
							role="img"
						/>
					) : null}
				</h3>
				{account.institutionName && (
					<p className="text-muted-foreground mt-0.5 flex items-center gap-1.5 text-sm">
						<LuLandmark className="size-3.5 shrink-0" />
						<span className="truncate">{account.institutionName}</span>
					</p>
				)}
				{account.destinationName !== typeLabel && (
					<AppBadge className="mt-1 flex" variant="secondary">
						{typeLabel}
					</AppBadge>
				)}
			</div>
		</article>
	);
}
