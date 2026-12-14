import { LuChevronRight } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { useOwnerName } from "@/components/sharing/use-owner-name";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { cn } from "@/lib/utils";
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
		<Button
			aria-label={`Ver contas de ${title}`}
			className={cn(
				"grid h-auto w-full grid-cols-[42px_minmax(0,1fr)_auto_16px] items-center justify-normal gap-3 rounded-none border-0 px-3.5 py-[13px] text-left font-normal whitespace-normal text-[#f4f4f8] active:bg-white/4",
				sharedOwner && `border-l-[3px] ${sharedOwner.stripe}`,
			)}
			onClick={onOpen}
			variant="ghost"
		>
			<InstitutionBrandTile institution={institution} size={42} />
			<span className="flex min-w-0 flex-col gap-1">
				<span className="truncate text-[15px] font-bold">{title}</span>
				<span className="flex flex-wrap gap-[5px]">
					<Chip className={smallChip} tone="muted">
						{accounts.length} {accounts.length === 1 ? "conta" : "contas"}
					</Chip>
					{sharedOwner ? (
						<Chip className={smallChip} tone="accent">
							{ownerName}
						</Chip>
					) : null}
				</span>
			</span>
			<span className="text-[14.5px] font-extrabold whitespace-nowrap tabular-nums">
				<PreferredMoneyAmount highlightNegative values={balances} />
			</span>
			<LuChevronRight aria-hidden="true" className="size-4 text-[#8b8b9e]" />
		</Button>
	);
}
