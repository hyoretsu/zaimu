import type { CSSProperties } from "react";
import { LuCreditCard, LuPlus, LuTicket } from "react-icons/lu";
import { CardFace } from "@/components/credit-cards";
import { formatAmount } from "@/components/transactions/NewTransactionDialog/amount-format";
import { accountBrand } from "@/components/transactions/NewTransactionDialog/use-account-options";
import { useIncomingShares } from "@/hooks/use-data-shares";
import type { CreditCard, FinancialAccount } from "@/lib/api";
import { asCardNetwork } from "@/lib/card-network";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { useCurrencyStore } from "@/stores/currency";

/** Legend colors of the limit bar, one per card in wallet order. */
const LEGEND_COLORS = ["#a78bfa", "#38bdf8", "#ffd23f", "#22e39a", "#ff8a96"];

const money: CSSProperties = {
	filter: "var(--zb)",
	opacity: "var(--zo)",
	transition: "filter .55s cubic-bezier(.22,.8,.3,1),opacity .55s ease",
};

const shimmer: CSSProperties = {
	animation: "zShim 1.5s ease-in-out infinite",
	background:
		"linear-gradient(90deg,rgba(255,255,255,.05) 25%,rgba(255,255,255,.13) 50%,rgba(255,255,255,.05) 75%)",
	backgroundSize: "200% 100%",
	borderRadius: 8,
	display: "inline-block",
};

const glass: CSSProperties = {
	backdropFilter: "blur(32px) saturate(1.6)",
	background: "linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))",
	border: "1px solid rgba(255,255,255,.07)",
	boxShadow: "inset 0 1px 0 rgba(255,255,255,.08),0 24px 50px -32px rgba(0,0,0,.95)",
	WebkitBackdropFilter: "blur(32px) saturate(1.6)",
};

/** Sum per currency, joined as "R$ 1.000,00 + US$ 200,00". */
function currencyTotals(values: { amount: number; currency: string }[], fallback: string) {
	const totals = new Map<string, number>();
	for (const { amount, currency } of values) totals.set(currency, (totals.get(currency) ?? 0) + amount);
	if (!totals.size) return formatAmount("0", fallback);
	return [...totals].map(([currency, amount]) => formatAmount(String(amount), currency)).join(" + ");
}

export const sortCards = (cards: CreditCard[]) =>
	cards.toSorted((first, second) =>
		getCreditCardDisplayName(first).localeCompare(getCreditCardDisplayName(second), "pt-BR", {
			sensitivity: "base",
		}),
	);

/** Total limit of the user's cards, what is still available and each card's share of the limit. */
export function CreditLimitHero({
	cards,
	loading,
	sharedCards,
}: {
	cards: CreditCard[];
	loading: boolean;
	sharedCards: { items: CreditCard[]; ownerId: string }[];
}) {
	const userCurrency = useCurrencyStore(state => state.currency);
	const shares = useIncomingShares();
	const sorted = sortCards(cards);
	const limitOf = (card: CreditCard) => ({
		amount: card.limit.effectiveLimit,
		currency: card.currency ?? "BRL",
	});
	const totalLimit = sorted.reduce((sum, card) => sum + Math.max(0, card.limit.effectiveLimit), 0);
	const count = sorted.length;
	const legend = [
		...sorted.map((card, index) => ({
			color: LEGEND_COLORS[index % LEGEND_COLORS.length]!,
			key: card.id,
			label: getCreditCardDisplayName(card),
			share: totalLimit > 0 ? Math.max(0, card.limit.effectiveLimit) / totalLimit : 0,
			value: formatAmount(String(card.limit.effectiveLimit), card.currency ?? "BRL"),
		})),
		...sharedCards.map(group => ({
			color: "rgba(255,255,255,.35)",
			key: `owner-${group.ownerId}`,
			label: `Cartões de ${shares.find(share => share.ownerId === group.ownerId)?.ownerName ?? "outra pessoa"}`,
			share: null,
			value: currencyTotals(group.items.map(limitOf), userCurrency),
		})),
	];

	return (
		<article
			aria-busy={loading}
			className="relative flex flex-col gap-[18px] overflow-hidden rounded-[28px] p-5 lg:p-[26px]"
			style={{
				animation: "zIn .7s .1s cubic-bezier(.22,.8,.3,1) both",
				backdropFilter: "blur(32px) saturate(1.6)",
				background: "linear-gradient(160deg,rgba(255,255,255,.08),rgba(255,255,255,.025) 60%)",
				border: "1px solid rgba(255,255,255,.1)",
				boxShadow: "inset 0 1px 0 rgba(255,255,255,.1),0 30px 60px -30px rgba(0,0,0,.95)",
				WebkitBackdropFilter: "blur(32px) saturate(1.6)",
			}}
		>
			<div
				aria-hidden="true"
				className="pointer-events-none absolute -top-[120px] -right-20 size-80 rounded-full"
				style={{ background: "oklch(0.55 0.14 285 / .1)", filter: "blur(80px)" }}
			/>
			<span className="relative inline-flex items-center gap-2 text-sm font-semibold text-white/90">
				<LuCreditCard aria-hidden="true" size={17} />
				Limite total
			</span>
			<div className="relative flex flex-col gap-2.5">
				<p
					className="m-0 text-[34px] leading-[1.3] font-extrabold tracking-[-0.035em] text-white tabular-nums lg:text-[42px]"
					style={money}
				>
					{loading ? (
						<span style={{ ...shimmer, height: "0.8em", width: 220 }} />
					) : (
						currencyTotals(sorted.map(limitOf), userCurrency)
					)}
				</p>
				<span className="inline-flex items-center gap-1.5 self-start rounded-full border border-white/16 bg-white/12 px-2.5 py-[5px] text-xs font-semibold text-white/92">
					{loading ? (
						<span style={{ ...shimmer, height: "0.75em", width: 150 }} />
					) : count ? (
						<span>
							<span style={money}>
								{currencyTotals(
									sorted.map(card => ({
										amount: card.limit.availableLimit,
										currency: card.currency ?? "BRL",
									})),
									userCurrency,
								)}
							</span>{" "}
							disponível · {count} {count === 1 ? "cartão" : "cartões"}
						</span>
					) : (
						"Cadastre um cartão para começar"
					)}
				</span>
			</div>
			<div aria-hidden="true" className="relative flex h-2.5 gap-1">
				{count && totalLimit > 0 ? (
					sorted.map((card, index) => (
						<span
							className="rounded-full"
							key={card.id}
							style={{
								background: LEGEND_COLORS[index % LEGEND_COLORS.length],
								flex: `${Math.max(0, card.limit.effectiveLimit)} 1 0`,
							}}
						/>
					))
				) : (
					<span
						className="flex-1 rounded-full"
						style={loading ? shimmer : { background: "rgba(255,255,255,.1)" }}
					/>
				)}
			</div>
			{legend.length ? (
				<div className="relative -mt-1.5 flex flex-col gap-0.5">
					{legend.map(row => (
						<div
							className="flex items-center gap-2.5 border-t border-white/10 py-[7px]"
							key={row.key}
						>
							<span
								className="size-2.5 shrink-0 rounded-[4px]"
								style={{ background: row.color }}
							/>
							<span className="min-w-0 flex-1 truncate text-sm text-white/88">{row.label}</span>
							{row.share !== null ? (
								<span className="text-xs text-white/60 tabular-nums">
									{Math.round(row.share * 100)}%
								</span>
							) : null}
							<span
								className="min-w-[104px] text-right text-sm font-bold text-white tabular-nums"
								style={money}
							>
								{row.value}
							</span>
						</div>
					))}
				</div>
			) : null}
		</article>
	);
}

/** Thumbnails of every card in the wallet plus a shortcut to register another one. */
export function CardStrip({
	accounts,
	cards,
	loading,
	onAddCard,
}: {
	accounts: ReadonlyMap<string, FinancialAccount>;
	cards: CreditCard[];
	loading: boolean;
	onAddCard: () => void;
}) {
	const sorted = sortCards(cards);
	const count = sorted.length;
	return (
		<article
			className="flex min-w-0 flex-col justify-between gap-3.5 rounded-[28px] p-5 lg:p-[26px]"
			style={{ ...glass, animation: "zIn .7s .2s cubic-bezier(.22,.8,.3,1) both" }}
		>
			<span className="flex items-center gap-3">
				<span
					className="flex size-[38px] items-center justify-center rounded-xl border"
					style={{
						background: "oklch(0.6 0.2 285 / .2)",
						borderColor: "oklch(0.7 0.18 285 / .38)",
						color: "oklch(0.76 0.17 285)",
					}}
				>
					<LuTicket aria-hidden="true" size={18} />
				</span>
				<span className="text-sm font-semibold text-[#c4c4d2]">Seus cartões</span>
			</span>
			<div className="-mx-1 flex [scrollbar-width:none] gap-2.5 overflow-x-auto px-1 pt-1.5 pb-2">
				{loading
					? [0, 1].map(index => (
							<span
								className="h-[84px] w-[132px] shrink-0"
								key={index}
								style={{ ...shimmer, borderRadius: 12 }}
							/>
						))
					: sorted.map(card => {
							const brand = accountBrand(accounts.get(card.financialAccountId));
							return (
								<CardFace
									art={brand.cardArt}
									bank={brand.label || "Cartão"}
									className="h-[84px] w-[132px] shrink-0"
									digits={card.lastFourDigits}
									key={card.id}
									network={asCardNetwork(card.cardNetwork)}
									size="sm"
								/>
							);
						})}
				<button
					aria-label="Cadastrar cartão"
					className="flex h-[84px] w-[132px] shrink-0 cursor-pointer flex-col items-center justify-center gap-[5px] rounded-xl border-2 border-dashed border-[oklch(0.7_0.18_285/.45)] bg-[oklch(0.55_0.21_285/.06)] transition-[background,border-color,transform] duration-250 hover:-translate-y-0.5 hover:border-[oklch(0.75_0.18_285/.8)] hover:bg-[oklch(0.55_0.21_285/.14)]"
					onClick={onAddCard}
					type="button"
				>
					<span className="flex size-[26px] items-center justify-center rounded-full bg-[oklch(0.55_0.21_285/.22)] text-white">
						<LuPlus aria-hidden="true" className="size-3.5" strokeWidth={2.4} />
					</span>
					<span className="text-[11px] font-bold text-[#f4f4f8]">
						{count ? "Adicionar" : "Cadastrar"}
					</span>
				</button>
			</div>
			<p className="m-0 text-[13px] text-[#8b8b9e]">
				<span className="text-[15px] font-extrabold text-white">{loading ? "…" : count}</span>{" "}
				{count === 1 ? "cartão cadastrado" : "cartões cadastrados"}
			</p>
		</article>
	);
}

/** Empty wallet: a dashed card that opens the registration and why a card is needed. */
export function EmptyWallet({ hiddenCount, onAddCard }: { hiddenCount: number; onAddCard: () => void }) {
	return (
		<div className="grid items-center gap-7 rounded-[18px] border border-dashed border-white/12 bg-white/2 px-[18px] py-[22px] lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:px-8 lg:py-7">
			<button
				className="flex aspect-[1.586] w-full max-w-[340px] cursor-pointer flex-col items-center justify-center gap-2 justify-self-center rounded-[20px] border-2 border-dashed border-[oklch(0.7_0.18_285/.45)] bg-[oklch(0.55_0.21_285/.06)] transition-[background,border-color,transform] duration-250 hover:-translate-y-0.5 hover:border-[oklch(0.75_0.18_285/.8)] hover:bg-[oklch(0.55_0.21_285/.14)] active:scale-[.97]"
				onClick={onAddCard}
				type="button"
			>
				<span className="flex size-10 items-center justify-center rounded-full bg-[oklch(0.55_0.21_285/.22)] text-white">
					<LuPlus aria-hidden="true" className="size-5" />
				</span>
				<span className="text-sm font-bold text-[#f4f4f8]">Cadastrar cartão</span>
				<span className="text-[11px] text-[#a3a3b4]">Necessário para registrar compras</span>
			</button>
			<div className="flex flex-col gap-2.5 text-center lg:text-left">
				<p className="m-0 text-lg font-bold text-[#f4f4f8]">
					{hiddenCount ? "Nenhum cartão visível" : "Nenhum cartão cadastrado"}
				</p>
				<p className="m-0 text-sm leading-normal text-pretty text-[#8b8b9e]">
					Cadastre seu cartão sem sair desta tela. Com ele, você registra compras, importa faturas e
					acompanha o limite.
				</p>
			</div>
		</div>
	);
}
