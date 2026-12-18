import { type ComponentProps, memo, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { AlignedGrid } from "@/components/ui/AlignedGrid";
import { Button } from "@/components/ui/Button";
import type { CreditCard, FinancialAccount } from "@/lib/api";
import { CreditCardManagementActions } from "./CreditCardManagementActions";
import { CreditCardOverviewCard } from "./CreditCardOverviewCard";
import { sortCards } from "./CreditCardsSummary";
import { pageButtons, walletPage } from "./wallet-pages";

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
	const [requestedPage, setRequestedPage] = useState(0);
	const top = useRef<HTMLDivElement>(null);
	const { end, items, page, pageCount, start } = walletPage(sortCards(cards), requestedPage);
	const goTo = (next: number) => {
		setRequestedPage(next);
		// Keep the new page's first row in view when the pager sits below the fold.
		if ((top.current?.getBoundingClientRect().top ?? 0) < 0)
			top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
	};
	return (
		<div className="flex scroll-mt-4 flex-col gap-4" ref={top}>
			<AlignedGrid className="md:grid-cols-2 xl:grid-cols-3">
				{items.map(card => (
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
			</AlignedGrid>
			{pageCount > 1 ? (
				<nav
					aria-label="Páginas da carteira"
					className="flex flex-wrap items-center justify-between gap-3"
				>
					<p className="m-0 text-xs text-[#8b8b9e]">
						Mostrando{" "}
						<span className="font-bold text-white tabular-nums">
							{start}–{end}
						</span>{" "}
						de <span className="font-bold text-white tabular-nums">{cards.length}</span> cartões
					</p>
					<div className="flex items-center gap-1.5">
						<Button
							aria-label="Página anterior"
							disabled={page === 0}
							onClick={() => goTo(page - 1)}
							size="icon"
							variant="outline"
						>
							<LuChevronLeft aria-hidden="true" className="size-4" />
						</Button>
						{pageButtons(pageCount, page).map((entry, index) =>
							entry === "gap" ? (
								<span
									aria-hidden="true"
									className="px-1 text-xs text-[#8b8b9e]"
									key={`gap-${index}`}
								>
									…
								</span>
							) : (
								<Button
									aria-current={entry === page ? "page" : undefined}
									aria-label={`Página ${entry + 1}`}
									className="w-auto min-w-9 px-2.5 tabular-nums"
									key={entry}
									onClick={() => goTo(entry)}
									size="icon"
									variant={entry === page ? "accent" : "outline"}
								>
									{entry + 1}
								</Button>
							),
						)}
						<Button
							aria-label="Próxima página"
							disabled={page === pageCount - 1}
							onClick={() => goTo(page + 1)}
							size="icon"
							variant="outline"
						>
							<LuChevronRight aria-hidden="true" className="size-4" />
						</Button>
					</div>
				</nav>
			) : null}
		</div>
	);
});
