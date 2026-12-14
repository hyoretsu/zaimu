import { useState } from "react";
import { LuEllipsis, LuSend, LuTrash2 } from "react-icons/lu";
import { AccountTransferDialog } from "@/components/account-transfers";
import { Button, buttonVariants } from "@/components/ui/Button";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { MenuItem, menuItemClassName, MenuPanel } from "@/components/ui/MenuPanel";
import { Popover, PopoverTrigger } from "@/components/ui/Popover";
import type { FinancialInstitution } from "@/lib/api";
import { cn } from "@/lib/utils";
import { InstitutionProfileDialog } from "./InstitutionProfileDialog";

const rowButtonClass = "h-9 rounded-[13px] text-[13px] [&_svg]:size-3.5";
const rowButton = buttonVariants({ className: rowButtonClass, size: "xl", variant: "outline" });
const iconButton = buttonVariants({ className: "size-[34px]", size: "icon-md", variant: "outline" });

/**
 * Profile, transfer and delete actions of an institution: icon buttons with a menu on the card (`icons`), or a
 * scrollable row of labelled buttons inside the phone accounts sheet (`row`).
 */
export function InstitutionActions({
	institution,
	layout = "icons",
	onDelete,
}: {
	institution: FinancialInstitution;
	layout?: "icons" | "row";
	onDelete: (institution: FinancialInstitution) => Promise<unknown>;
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
	const confirmation = `Excluir ${institution.name}? Produtos serão mantidos sem instituição.`;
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
				<ConfirmActionButton
					className={cn(
						rowButtonClass,
						"border-[rgba(251,113,133,.3)] bg-[rgba(251,113,133,.08)] text-[#fecdd3] hover:bg-[rgba(251,113,133,.2)] hover:text-[#fecdd3]",
					)}
					confirmation={confirmation}
					confirmChildren={
						<>
							<LuTrash2 aria-hidden="true" /> Confirmar exclusão
						</>
					}
					onConfirm={async () => {
						await onDelete(institution);
					}}
					size="xl"
					variant="outline"
				>
					<LuTrash2 aria-hidden="true" /> Excluir instituição
				</ConfirmActionButton>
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
					<ConfirmActionButton
						className={menuItemClassName(true)}
						confirmation={confirmation}
						onConfirm={async () => {
							await onDelete(institution);
						}}
						variant="ghost"
					>
						<LuTrash2 /> Excluir instituição
					</ConfirmActionButton>
				</MenuPanel>
			</Popover>
		</>
	);
}
