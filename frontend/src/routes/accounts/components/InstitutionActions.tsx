import { useState } from "react";
import { LuEllipsis, LuSend, LuTrash2 } from "react-icons/lu";
import { AccountTransferDialog } from "@/components/account-transfers";
import { Button } from "@/components/ui/Button";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import type { FinancialInstitution } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
	accountsIconButton,
	accountsMenuDangerItem,
	accountsMenuItem,
	accountsMenuPanel,
	accountsSecondaryButton,
} from "./accounts-styles";
import { InstitutionProfileDialog } from "./InstitutionProfileDialog";

const rowButton = cn(accountsSecondaryButton, "h-9 rounded-[13px] text-[13px] [&_svg]:size-3.5");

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
				<button className={rowButton} onClick={() => setTransferOpen(true)} type="button">
					<LuSend aria-hidden="true" /> Transferir contas
				</button>
				<ConfirmActionButton
					className={cn(
						rowButton,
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
					size="sm"
					variant="destructive"
				>
					<LuTrash2 aria-hidden="true" /> Excluir instituição
				</ConfirmActionButton>
			</div>
		);
	return (
		<>
			{transferDialog}
			<InstitutionProfileDialog
				institution={institution}
				triggerClassName={cn(accountsIconButton, "size-[34px]")}
			/>
			<Popover onOpenChange={setMenuOpen} open={menuOpen}>
				<PopoverTrigger asChild>
					<Button
						aria-label={`Mais ações de ${institution.name}`}
						className={cn(accountsIconButton, "size-[34px]")}
						size="icon-sm"
						variant="outline"
					>
						<LuEllipsis />
					</Button>
				</PopoverTrigger>
				<PopoverContent align="end" className={accountsMenuPanel} sideOffset={6}>
					<Button
						className={accountsMenuItem}
						onClick={() => {
							setMenuOpen(false);
							setTransferOpen(true);
						}}
						size="sm"
						variant="outline"
					>
						<LuSend /> Transferir contas
					</Button>
					<ConfirmActionButton
						className={accountsMenuDangerItem}
						confirmation={confirmation}
						onConfirm={async () => {
							await onDelete(institution);
						}}
						size="sm"
						variant="destructive"
					>
						<LuTrash2 /> Excluir instituição
					</ConfirmActionButton>
				</PopoverContent>
			</Popover>
		</>
	);
}
