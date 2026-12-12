import { LuChevronRight } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { useOwnerName } from "@/components/sharing/use-owner-name";
import { cn } from "@/lib/utils";
import { accountsChip, accountsSharedChip } from "../accounts-styles";
import { InstitutionBrandTile } from "./InstitutionBrandTile";
import type { InstitutionGroupSummary } from "./types";

const smallChip = "h-5 px-[7px] text-[11px]";

/** Phone row of an institution inside the institutions list; tapping opens its accounts. */
export function InstitutionGroupRow({
	group,
	onOpen,
}: {
	group: InstitutionGroupSummary;
	onOpen: () => void;
}) {
	const { accounts, balances, institution, sharedOwner, title } = group;
	const ownerName = useOwnerName(sharedOwner?.ownerId ?? "");
	return (
		<button
			aria-label={`Ver contas de ${title}`}
			className={cn(
				"grid w-full cursor-pointer grid-cols-[42px_minmax(0,1fr)_auto_16px] items-center gap-3 border-0 bg-transparent px-3.5 py-[13px] text-left text-[#f4f4f8] transition-colors active:bg-white/4",
				sharedOwner && `border-l-[3px] ${sharedOwner.stripe}`,
			)}
			onClick={onOpen}
			type="button"
		>
			<InstitutionBrandTile institution={institution} size={42} />
			<span className="flex min-w-0 flex-col gap-1">
				<span className="truncate text-[15px] font-bold">{title}</span>
				<span className="flex flex-wrap gap-[5px]">
					<span className={cn(accountsChip, smallChip, "text-[#c4c4d2]")}>
						{accounts.length} {accounts.length === 1 ? "conta" : "contas"}
					</span>
					{sharedOwner ? (
						<span className={cn(accountsSharedChip, smallChip)}>{ownerName}</span>
					) : null}
				</span>
			</span>
			<span className="text-[14.5px] font-extrabold whitespace-nowrap tabular-nums">
				<PreferredMoneyAmount highlightNegative values={balances} />
			</span>
			<LuChevronRight aria-hidden="true" className="size-4 text-[#8b8b9e]" />
		</button>
	);
}
