import { useState } from "react";
import { LuEllipsis, LuSend } from "react-icons/lu";
import { AccountTransferDialog } from "@/components/account-transfers";
import { Button, buttonVariants } from "@/components/ui/Button";
import { MenuItem, MenuPanel } from "@/components/ui/MenuPanel";
import { Popover, PopoverTrigger } from "@/components/ui/Popover";
import type { FinancialInstitution } from "@/lib/api";
import { InstitutionProfileDialog } from "./InstitutionProfileDialog";

const rowButtonClass = "h-9 rounded-[13px] text-[13px] [&_svg]:size-3.5";
const rowButton = buttonVariants({ className: rowButtonClass, size: "xl", variant: "outline" });
const iconButton = buttonVariants({ className: "size-[34px]", size: "icon-md", variant: "outline" });

/**
 * Profile and transfer actions of an institution: icon buttons with a menu on the card (`icons`), or a
 * scrollable row of labelled buttons inside the phone accounts sheet (`row`).
 */
export function InstitutionActions({
	institution,
	layout = "icons",
}: {
	institution: FinancialInstitution;
	layout?: "icons" | "row";
}) {
	const [menuOpen, setMenuOpen] = useState(false);
	const [transferOpen, setTransferOpen] = useState(false);
	const transferDialog = (
		<AccountTransferDialog
			hideTrigger
			institutionId={institution.id}
			onOpenChange={setTransferOpen}
			open={transferOpen}
		/>
	);
	if (layout === "row")
		return (
			<div className="flex [scrollbar-width:none] gap-2 overflow-x-auto">
				{transferDialog}
				<InstitutionProfileDialog institution={institution} showLabel triggerClassName={rowButton} />
				<Button
					className={rowButtonClass}
					onClick={() => setTransferOpen(true)}
					size="xl"
					variant="outline"
				>
					<LuSend aria-hidden="true" /> Transferir contas
				</Button>
			</div>
		);
	return (
		<>
			{transferDialog}
			<InstitutionProfileDialog institution={institution} triggerClassName={iconButton} />
			<Popover onOpenChange={setMenuOpen} open={menuOpen}>
				<PopoverTrigger asChild>
					<Button aria-label={`Mais ações de ${institution.name}`} size="icon-md" variant="outline">
						<LuEllipsis />
					</Button>
				</PopoverTrigger>
				<MenuPanel align="end" sideOffset={6}>
					<MenuItem
						onClick={() => {
							setMenuOpen(false);
							setTransferOpen(true);
						}}
					>
						<LuSend /> Transferir contas
					</MenuItem>
				</MenuPanel>
			</Popover>
		</>
	);
}
