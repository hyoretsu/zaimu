import { type PointerEvent, useRef } from "react";
import { LuCheck, LuChevronLeft, LuChevronRight, LuPlus } from "react-icons/lu";
import { isForeign, useOwnerLabel } from "@/components/sharing";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { useIncomingShares } from "@/hooks/use-data-shares";
import type { CreditCard, FinancialAccount } from "@/lib/api";
import { asCardNetwork } from "@/lib/card-network";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { useCurrencyStore } from "@/stores/currency";
import { formatAmount } from "./amount-format";
import { cardProductLabel } from "./card-face";
import { CardNetworkMark } from "./CardNetworkMark";
import { FieldLabel } from "./FieldLabel";
import { ACCENT } from "./transaction-kinds";
import { accountBrand } from "./use-account-options";

const CARD_WIDTH = 212;
const CARD_GAP = 12;

const arrowButton =
	"flex size-[30px] cursor-pointer items-center justify-center rounded-[10px] border border-white/10 bg-white/4 text-[#c4c4d2] transition-[background,transform] duration-200 hover:bg-white/10 active:scale-90";

const shimmer = {
	animation: "zShim 1.4s ease-in-out infinite",
	background:
		"linear-gradient(90deg,rgba(255,255,255,.04) 25%,rgba(255,255,255,.1) 50%,rgba(255,255,255,.04) 75%)",
	backgroundSize: "200% 100%",
};

/** Horizontal card wallet: each card shows its bank colors, network, product, last digits and available limit. */
export function CardCarousel({
	accounts,
	cards,
	error,
	loadError,
	loading,
	onAddCard,
	onRetry,
	onValueChange,
	value,
}: {
	accounts: FinancialAccount[];
	cards: CreditCard[];
	error?: string | null;
	loadError: boolean;
	loading: boolean;
	onAddCard: () => void;
	onRetry: () => void;
	onValueChange: (cardId: string) => void;
	value: string;
}) {
	const ownerLabel = useOwnerLabel();
	const shares = useIncomingShares();
	const userCurrency = useCurrencyStore(state => state.currency);
	const rootRef = useRef<HTMLDivElement>(null);
	const drag = useRef<{ moved: boolean; scrollLeft: number; x: number } | null>(null);
	const justDragged = useRef(false);
	const viewport = () => rootRef.current?.querySelector<HTMLElement>("[data-slot=scroll-area-viewport]");
	const center = (element: HTMLElement) => {
		const container = viewport();
		container?.scrollTo({
			behavior: "smooth",
			left: element.offsetLeft - (container.clientWidth - element.offsetWidth) / 2,
		});
	};
	const step = (direction: number) =>
		viewport()?.scrollBy({ behavior: "smooth", left: direction * (CARD_WIDTH + CARD_GAP) });
	const endDrag = () => {
		const state = drag.current;
		drag.current = null;
		const container = viewport();
		if (!state?.moved || !container) return;
		justDragged.current = true;
		setTimeout(() => {
			justDragged.current = false;
		}, 50);
		container.style.cursor = "";
		container.style.scrollSnapType = "";
	};
	const hasCards = !loading && !loadError && cards.length > 0;

	return (
		<div className="flex flex-col gap-2.5">
			<FieldLabel
				error={error}
				required
				trailing={
					hasCards ? (
						<span className="flex gap-1">
							<button
								aria-label="Cartão anterior"
								className={arrowButton}
								onClick={() => step(-1)}
								type="button"
							>
								<LuChevronLeft aria-hidden="true" className="size-4" />
							</button>
							<button
								aria-label="Próximo cartão"
								className={arrowButton}
								onClick={() => step(1)}
								type="button"
							>
								<LuChevronRight aria-hidden="true" className="size-4" />
							</button>
						</span>
					) : null
				}
			>
				Cartão
			</FieldLabel>
			<div className="relative -mx-[22px]">
				{loading ? (
					<>
						<div aria-hidden="true" className="flex gap-3 overflow-hidden px-[22px] pt-2 pb-2.5">
							{[0, 1, 2].map(index => (
								<span
									className="h-[134px] shrink-0 rounded-2xl"
									key={index}
									style={{
										...shimmer,
										animationDelay: `${index * 0.12}s`,
										width: CARD_WIDTH,
									}}
								/>
							))}
						</div>
						<p className="mx-[22px] mb-2 text-xs text-[#8b8b9e]">Carregando cartões…</p>
					</>
				) : loadError ? (
					<div className="mx-[22px] mt-2 mb-3.5 flex items-center justify-between gap-3 rounded-2xl border border-[rgba(255,77,109,.3)] bg-[rgba(255,77,109,.06)] px-4 py-3.5">
						<span className="text-[13px] text-[#ffb3bd]">Não foi possível carregar cartões.</span>
						<button
							className="h-[34px] cursor-pointer rounded-[10px] border border-white/14 bg-white/5 px-3 text-[13px] font-semibold whitespace-nowrap text-[#f4f4f8] hover:bg-white/10"
							onClick={onRetry}
							type="button"
						>
							Tentar novamente
						</button>
					</div>
				) : cards.length === 0 ? (
					<div className="flex justify-center px-[22px] pt-2 pb-3.5">
						<button
							className="flex aspect-[1.586] w-full max-w-[400px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[20px] border-2 border-dashed border-[oklch(0.7_0.18_285/.45)] bg-[oklch(0.55_0.21_285/.06)] transition-[background,border-color,transform] duration-250 hover:-translate-y-0.5 hover:border-[oklch(0.75_0.18_285/.8)] hover:bg-[oklch(0.55_0.21_285/.14)] active:scale-[.97]"
							onClick={onAddCard}
							type="button"
						>
							<span className="flex size-10 items-center justify-center rounded-full bg-[oklch(0.55_0.21_285/.22)] text-white">
								<LuPlus aria-hidden="true" className="size-5" />
							</span>
							<span className="text-sm font-bold text-[#f4f4f8]">Cadastrar cartão</span>
							<span className="text-[11px] text-[#a3a3b4]">
								Necessário para registrar compras
							</span>
						</button>
					</div>
				) : (
					<ScrollArea
						className="[&>[data-slot=scroll-area-viewport]]:snap-x [&>[data-slot=scroll-area-viewport]]:snap-mandatory"
						horizontalScrollbar
						ref={rootRef}
						verticalScrollbar={false}
					>
						<div
							className="flex w-max cursor-grab gap-3 px-[22px] pt-2 pb-4 select-none"
							onPointerCancel={endDrag}
							onPointerDown={(event: PointerEvent) => {
								if (event.pointerType !== "mouse" || event.button !== 0) return;
								const container = viewport();
								if (container)
									drag.current = {
										moved: false,
										scrollLeft: container.scrollLeft,
										x: event.clientX,
									};
							}}
							onPointerLeave={endDrag}
							onPointerMove={(event: PointerEvent) => {
								const state = drag.current;
								const container = viewport();
								if (!state || !container) return;
								const delta = event.clientX - state.x;
								if (!state.moved && Math.abs(delta) > 5) {
									state.moved = true;
									container.style.scrollSnapType = "none";
									container.style.cursor = "grabbing";
								}
								if (state.moved) container.scrollLeft = state.scrollLeft - delta;
							}}
							onPointerUp={endDrag}
						>
							{cards.map(card => {
								const cardAccount = accounts.find(
									account => account.id === card.financialAccountId,
								);
								const brand = accountBrand(cardAccount);
								const name = ownerLabel(getCreditCardDisplayName(card), card);
								const bank = brand.label || cardAccount?.institution?.name || "Cartão";
								const product = cardProductLabel({
									bank,
									currency: card.currency,
									name: getCreditCardDisplayName(card),
									owner: isForeign(card)
										? (shares.find(share => share.ownerId === card.ownerId)?.ownerName ??
											null)
										: null,
									userCurrency,
								});
								const on = value === card.id;
								const dim = Boolean(value) && !on;
								return (
									<button
										aria-label={name}
										aria-pressed={on}
										className="relative h-[134px] shrink-0 cursor-pointer snap-center p-0"
										key={card.id}
										onClick={event => {
											if (justDragged.current) return;
											onValueChange(card.id);
											center(event.currentTarget);
										}}
										style={{
											opacity: dim ? 0.55 : 1,
											transform: on ? "translateY(-4px)" : dim ? "scale(.94)" : "none",
											transition:
												"transform .4s cubic-bezier(.34,1.4,.64,1), opacity .3s",
											width: CARD_WIDTH,
										}}
										type="button"
									>
										<span
											className="relative flex size-full flex-col justify-between overflow-hidden rounded-2xl px-4 py-3.5 text-left"
											style={{
												background: brand.cardArt,
												boxShadow: on
													? "0 0 0 2px #14141a, 0 0 0 4px oklch(0.7 0.18 285), 0 16px 30px -12px rgba(124,58,237,.6)"
													: error
														? "0 0 0 2px rgba(255,77,109,.6)"
														: "inset 0 1px 0 rgba(255,255,255,.2), 0 10px 24px -14px rgba(0,0,0,.9)",
												transition: "box-shadow .3s",
											}}
										>
											<span
												className="pointer-events-none absolute inset-0"
												style={{
													background:
														"radial-gradient(120% 80% at 100% 0%,rgba(255,255,255,.22),transparent 55%)",
												}}
											/>
											<span
												className="pointer-events-none absolute inset-0"
												style={{
													background:
														"linear-gradient(0deg,rgba(18,18,24,.92) 22%,rgba(18,18,24,0) 48%)",
												}}
											/>
											<span className="relative flex items-start justify-start gap-2">
												<span className="truncate text-[13px] font-extrabold tracking-[-0.01em] text-white">
													{bank}
												</span>
												<CardNetworkMark network={asCardNetwork(card.cardNetwork)} />
											</span>
											<span
												className="relative block h-[22px] w-[30px] rounded-[5px]"
												style={{
													background: "linear-gradient(135deg,#f7dd8a,#b8913a)",
													boxShadow: "inset 0 0 0 1px rgba(0,0,0,.15)",
												}}
											/>
											<span className="relative flex items-end justify-between gap-2">
												<span className="flex min-w-0 flex-col gap-0.5">
													<span className="truncate text-[10px] font-semibold text-white/70">
														{product}
													</span>
													<span className="text-[13px] font-bold tracking-[.12em] text-white tabular-nums">
														•••• {card.lastFourDigits ?? "••••"}
													</span>
												</span>
												<span className="flex flex-col gap-0.5 text-right">
													<span className="text-[10px] font-semibold text-white/70">
														Disponível
													</span>
													<span className="text-xs font-extrabold whitespace-nowrap text-white tabular-nums">
														{formatAmount(
															String(card.limit.availableLimit),
															card.currency ?? "BRL",
														)}
													</span>
												</span>
											</span>
										</span>
										<span
											className="absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full border-2 border-[#14141a] text-white"
											style={{
												background: ACCENT,
												transform: on ? "scale(1)" : "scale(0)",
												transition: "transform .32s cubic-bezier(.34,1.56,.64,1)",
											}}
										>
											<LuCheck aria-hidden="true" className="size-3" strokeWidth={3} />
										</span>
									</button>
								);
							})}
						</div>
					</ScrollArea>
				)}
			</div>
		</div>
	);
}
