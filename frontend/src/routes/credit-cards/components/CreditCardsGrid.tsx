import { type ComponentProps, memo } from "react";
import type { CreditCard, FinancialAccount } from "@/lib/api";
import { CreditCardManagementActions } from "./CreditCardManagementActions";
import { CreditCardOverviewCard } from "./CreditCardOverviewCard";
import { sortCards } from "./CreditCardsSummary";

type Props = Pick<ComponentProps<typeof CreditCardManagementActions>, "onDelete" | "onHide" | "onUpdate"> & {
	cards: CreditCard[];
	/** Financial account per id (`CreditCard.financialAccountId`), for each card's institution brand. */
	accounts?: ReadonlyMap<string, FinancialAccount>;
	onAddPurchase: (id: string) => void;
	onViewStatements: (id: string) => void;
};

// Modal/pending changes must not rebuild every card's controls and edit dialog.
export const CreditCardsGrid = memo(function CreditCardsGrid({
	accounts,
	cards,
	onAddPurchase,
	onDelete,
	onHide,
	onUpdate,
	onViewStatements,
}: Props) {
	const sortedCards = sortCards(cards);
	return (
		<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
			{sortedCards.map(card => (
				<CreditCardOverviewCard
					account={accounts?.get(card.financialAccountId)}
					card={card}
					key={card.id}
					managementActions={
						card.access === "VIEW" ? undefined : (
							<CreditCardManagementActions
								card={card}
								onDelete={onDelete}
								onHide={onHide}
								onUpdate={onUpdate}
							/>
						)
					}
					onAddPurchase={() => onAddPurchase(card.id)}
					onViewStatements={() => onViewStatements(card.id)}
				/>
			))}
		</div>
	);
});
