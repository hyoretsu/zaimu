import { type ComponentProps, memo } from "react";
import type { CreditCard } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { CreditCardManagementActions } from "./CreditCardManagementActions";
import { CreditCardOverviewCard } from "./CreditCardOverviewCard";

type Props = Pick<ComponentProps<typeof CreditCardManagementActions>, "onDelete" | "onHide" | "onUpdate"> & {
	cards: CreditCard[];
	/** Institution logo per financial account id (`CreditCard.financialAccountId`). */
	institutionLogoUrls?: ReadonlyMap<string, string | null>;
	onAddPurchase: (id: string) => void;
	onViewStatements: (id: string) => void;
};

// Modal/pending changes must not rebuild every card's controls and edit dialog.
export const CreditCardsGrid = memo(function CreditCardsGrid({
	cards,
	institutionLogoUrls,
	onAddPurchase,
	onDelete,
	onHide,
	onUpdate,
	onViewStatements,
}: Props) {
	const sortedCards = cards.toSorted((first, second) =>
		getCreditCardDisplayName(first).localeCompare(getCreditCardDisplayName(second), "pt-BR", {
			sensitivity: "base",
		}),
	);
	return (
		<section className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
			{sortedCards.map(card => (
				<CreditCardOverviewCard
					card={card}
					institutionLogoUrl={institutionLogoUrls?.get(card.financialAccountId)}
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
		</section>
	);
});
