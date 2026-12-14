import type { CSSProperties, ReactNode } from "react";
import { LuX } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogBody, DialogClose, DialogDescription, DialogTitle } from "@/components/ui/Dialog";
import { GlassDialogContent } from "@/components/ui/GlassDialog";
import { InstitutionBrandTile } from "./InstitutionBrandTile";
import type { InstitutionGroupSummary } from "./types";

/** Dialog width for the number of account cards side by side (up to three). */
const widths = [420, 420, 720, 1040] as const;

/** Glass dialog with every account of an institution; `actions` go above the cards and `footer` below them. */
export function InstitutionAccountsDialog({
	actions,
	children,
	footer,
	group,
	groupId,
	mobile,
	onOpenChange,
	open,
}: {
	actions?: ReactNode;
	children: ReactNode;
	footer?: ReactNode;
	group: InstitutionGroupSummary;
	groupId: string;
	mobile: boolean;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const { accounts, balances, institution, title } = group;
	const columns = Math.min(Math.max(accounts.length, 1), 3);
	return (
		<Dialog
			onOpenChange={onOpenChange}
			open={open}
			url={{ clear: [], parameter: "institutionId", value: groupId }}
		>
			<GlassDialogContent className="flex max-h-[calc(100dvh-4rem)] flex-col" width={widths[columns]}>
				<div className="flex shrink-0 items-center gap-3.5 border-b border-white/6 px-[22px] pt-5 pb-4 max-sm:px-4">
					<InstitutionBrandTile institution={institution} size={44} />
					<div className="min-w-0 flex-1">
						<DialogTitle className="m-0 truncate text-[19px] font-extrabold tracking-[-0.02em] text-[#f4f4f8]">
							{title}
						</DialogTitle>
						<DialogDescription className="m-0 mt-0.5 text-[13px] text-[#8b8b9e]">
							{accounts.length} {accounts.length === 1 ? "conta" : "contas"} ·{" "}
							<PreferredMoneyAmount values={balances} />
						</DialogDescription>
					</div>
					<DialogClose asChild>
						<Button aria-label="Fechar" size="icon-lg" variant="outline">
							<LuX aria-hidden="true" className="size-4" />
						</Button>
					</DialogClose>
				</div>
				<DialogBody className="m-0 min-h-0 flex-1">
					<div className="flex flex-col gap-3 px-[22px] pt-[18px] pb-[22px] max-sm:px-3.5">
						{actions}
						<div
							className="grid grid-cols-1 gap-3 sm:[grid-template-columns:repeat(var(--columns),minmax(0,1fr))] sm:gap-3.5"
							style={{ "--columns": mobile ? 1 : columns } as CSSProperties}
						>
							{children}
						</div>
					</div>
				</DialogBody>
				{footer}
			</GlassDialogContent>
		</Dialog>
	);
}
