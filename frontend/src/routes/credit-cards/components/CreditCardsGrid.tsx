import { type ComponentProps, memo, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import type { CreditCard, FinancialAccount } from "@/lib/api";
import { CreditCardManagementActions } from "./CreditCardManagementActions";
import { CreditCardOverviewCard } from "./CreditCardOverviewCard";
import { sortCards } from "./CreditCardsSummary";
import { pageButtons, walletPage } from "./wallet-pages";

const pagerButton =
	"flex h-9 min-w-9 cursor-pointer items-center justify-center rounded-[11px] border px-2.5 text-[13px] font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-40";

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
			<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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
			</div>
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
						<button
							aria-label="Página anterior"
							className={`${pagerButton} border-white/10 bg-white/4 text-[#e4e4ee] enabled:hover:border-white/28`}
							disabled={page === 0}
							onClick={() => goTo(page - 1)}
							type="button"
						>
							<LuChevronLeft aria-hidden="true" className="size-4" />
						</button>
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
								<button
									aria-current={entry === page ? "page" : undefined}
									aria-label={`Página ${entry + 1}`}
									className={`${pagerButton} ${
										entry === page
											? "border-[oklch(0.7_0.18_285/.6)] bg-[oklch(0.55_0.21_285/.28)] text-white"
											: "border-white/10 bg-white/4 text-[#c4c4d2] hover:border-white/28"
									}`}
									key={entry}
									onClick={() => goTo(entry)}
									type="button"
								>
									{entry + 1}
								</button>
							),
						)}
						<button
							aria-label="Próxima página"
							className={`${pagerButton} border-white/10 bg-white/4 text-[#e4e4ee] enabled:hover:border-white/28`}
							disabled={page === pageCount - 1}
							onClick={() => goTo(page + 1)}
							type="button"
						>
							<LuChevronRight aria-hidden="true" className="size-4" />
						</button>
					</div>
				</nav>
			) : null}
		</div>
	);
});
