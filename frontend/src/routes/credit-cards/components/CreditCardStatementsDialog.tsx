import { Fragment, useState } from "react";
import { Dialog, DialogContent } from "@/components/ui/Dialog";
import type { CreditCard } from "@/lib/api";
import { CreatePurchaseDialog } from "./CreatePurchaseDialog";
import { CreditCardStatementBrowser } from "./CreditCardStatementBrowser";
import { statementViewParameters } from "./statement-modal-context";

export function CreditCardStatementsDialog({
	card,
	onOpenChange,
}: {
	card: CreditCard | null;
	onOpenChange: (open: boolean) => void;
}) {
	const [isCreatePurchaseOpen, setIsCreatePurchaseOpen] = useState(false);
	return (
		<Dialog
			onOpenChange={onOpenChange}
			open={Boolean(card)}
			url={card ? { clear: statementViewParameters, parameter: "card", value: card.id } : undefined}
		>
			<DialogContent className="gap-4 p-4 sm:max-w-5xl sm:gap-6 sm:p-6 [&>[data-slot=dialog-close]]:hidden">
				{card && (
					// One keyed boundary per card: sibling keys must be unique, or React orphans a subtree
					// on close and leaves its portaled popovers and tooltips on screen.
					<Fragment key={card.id}>
						<CreditCardStatementBrowser
							card={card}
							onAddPurchase={() => setIsCreatePurchaseOpen(true)}
						/>
						<CreatePurchaseDialog
							initialCardId={card.id}
							lockCard
							onOpenChange={setIsCreatePurchaseOpen}
							open={isCreatePurchaseOpen}
						/>
					</Fragment>
				)}
			</DialogContent>
		</Dialog>
	);
}
