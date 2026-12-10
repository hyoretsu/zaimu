import { type CSSProperties, useState } from "react";
import { LuChevronDown, LuCreditCard, LuPlus, LuSearch, LuTicket, LuX } from "react-icons/lu";
import { CardFace } from "@/components/credit-cards";
import { formatAmount } from "@/components/transactions/NewTransactionDialog/amount-format";
import { accountBrand } from "@/components/transactions/NewTransactionDialog/use-account-options";
import { useIncomingShares } from "@/hooks/use-data-shares";
import type { CreditCard, FinancialAccount } from "@/lib/api";
import { asCardNetwork, CARD_NETWORK_LABELS } from "@/lib/card-network";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { getLocalDateKey } from "@/lib/date";
import { useCurrencyStore } from "@/stores/currency";
import { cardMatchesSearch, STACK_SIZE, stackOrder } from "./card-stack";

/** Legend colors of the limit bar, one per card in wallet order. */
const LEGEND_COLORS = ["#a78bfa", "#38bdf8", "#ffd23f", "#22e39a", "#ff8a96"];
/** Legend rows shown before "Expandir". */
const LEGEND_ROWS = 5;
/** Height of a stacked card and how much of each card behind it peeks out. */
const STACK_CARD_HEIGHT = 189;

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

/** Current statement of a card: what it owes so far and whether the statement already closed. */
export function currentBill(card: CreditCard) {
	const statement = card.currentStatement;
	return {
		amount: Math.max(0, statement?.balanceAmount ?? 0),
		closed: Boolean(statement && statement.statementDate.slice(0, 10) <= getLocalDateKey()),
	};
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
	const [legendExpanded, setLegendExpanded] = useState(false);
	const sorted = sortCards(cards);
	const limitOf = (card: CreditCard) => ({
		amount: card.limit.effectiveLimit,
		currency: card.currency ?? "BRL",
	});
	const totalLimit = sorted.reduce((sum, card) => sum + Math.max(0, card.limit.effectiveLimit), 0);
	const count = sorted.length;
	// Largest limits first; colors keep the wallet order so they match the bar.
	const legend = [
		...sorted
			.map((card, index) => ({
				color: LEGEND_COLORS[index % LEGEND_COLORS.length]!,
				key: card.id,
				label: getCreditCardDisplayName(card),
				limit: Math.max(0, card.limit.effectiveLimit),
				share: totalLimit > 0 ? Math.max(0, card.limit.effectiveLimit) / totalLimit : 0,
				value: formatAmount(String(card.limit.effectiveLimit), card.currency ?? "BRL"),
			}))
			.sort((first, second) => second.limit - first.limit),
		...sharedCards.map(group => ({
			color: "rgba(255,255,255,.35)",
			key: `owner-${group.ownerId}`,
			label: `Cartões de ${shares.find(share => share.ownerId === group.ownerId)?.ownerName ?? "outra pessoa"}`,
			share: null,
			value: currencyTotals(group.items.map(limitOf), userCurrency),
		})),
	];
	const hiddenRows = legend.length - LEGEND_ROWS;
	const legendShown = legendExpanded || hiddenRows <= 0 ? legend : legend.slice(0, LEGEND_ROWS);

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
					{legendShown.map(row => (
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
					{hiddenRows > 0 ? (
						<button
							aria-expanded={legendExpanded}
							className="mt-1.5 flex h-8 cursor-pointer items-center gap-1.5 self-start rounded-[10px] border border-white/12 bg-white/5 px-3 text-xs font-semibold text-[#e4e4ee] transition-colors hover:border-white/30"
							onClick={() => setLegendExpanded(expanded => !expanded)}
							type="button"
						>
							<LuChevronDown
								aria-hidden="true"
								className={`size-3.5 transition-transform duration-300 ${legendExpanded ? "rotate-180" : ""}`}
							/>
							{legendExpanded ? "Minimizar" : `Expandir · mais ${hiddenRows}`}
						</button>
					) : null}
				</div>
			) : null}
		</article>
	);
}

/**
 * The wallet as a stack: up to five cards peek out above the focused one, and the dots bring any card to the front.
 */
export function CardStack({
	accounts,
	cards,
	focusAccountId,
	loading,
	onAddCard,
}: {
	accounts: ReadonlyMap<string, FinancialAccount>;
	cards: CreditCard[];
	/** A card just registered: it comes to the front once it shows up in the wallet. */
	focusAccountId?: string;
	loading: boolean;
	onAddCard: () => void;
}) {
	const sorted = sortCards(cards);
	const count = sorted.length;
	const [search, setSearch] = useState("");
	const label = (card: CreditCard) => getCreditCardDisplayName(card);
	const visible = sorted.filter(card => {
		const network = asCardNetwork(card.cardNetwork);
		return cardMatchesSearch(
			[
				label(card),
				accountBrand(accounts.get(card.financialAccountId)).label,
				card.lastFourDigits,
				network ? CARD_NETWORK_LABELS[network] : null,
			],
			search,
		);
	});
	const shown = visible.length;
	const [picked, setPicked] = useState<{ cardId: string; focusAccountId?: string }>();
	// A newer registration wins over the card picked before it.
	const frontIndex =
		picked && picked.focusAccountId === focusAccountId
			? visible.findIndex(card => card.id === picked.cardId)
			: visible.findIndex(card => card.financialAccountId === focusAccountId);
	const front = Math.max(0, frontIndex);
	const setFrontId = (cardId: string) => setPicked({ cardId, focusAccountId });
	const order = stackOrder(shown, front);
	return (
		<article
			className="flex min-w-0 flex-col gap-4 rounded-[28px] p-5 [--peek:30px] lg:p-[26px] lg:[--peek:34px]"
			style={{ ...glass, animation: "zIn .7s .2s cubic-bezier(.22,.8,.3,1) both" }}
		>
			<div className="flex items-center gap-3">
				<span
					className="flex size-[38px] shrink-0 items-center justify-center rounded-xl border"
					style={{
						background: "oklch(0.6 0.2 285 / .2)",
						borderColor: "oklch(0.7 0.18 285 / .38)",
						color: "oklch(0.76 0.17 285)",
					}}
				>
					<LuTicket aria-hidden="true" size={18} />
				</span>
				<div className="min-w-0 flex-1">
					<p className="m-0 text-sm font-semibold text-[#c4c4d2]">Seus cartões</p>
					<p className="m-0 mt-0.5 text-xs text-[#8b8b9e]">
						<span className="font-extrabold text-white">{loading ? "…" : count}</span>{" "}
						{count === 1 ? "cartão cadastrado" : "cartões cadastrados"}
					</p>
				</div>
				<button
					aria-label="Cadastrar cartão"
					className="flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-[11px] border border-white/10 bg-white/4 text-[#e4e4ee] transition-colors hover:border-white/28"
					onClick={onAddCard}
					title="Cadastrar cartão"
					type="button"
				>
					<LuPlus aria-hidden="true" className="size-[15px]" strokeWidth={2.4} />
				</button>
			</div>
			{!loading && count > 1 ? (
				<span className="relative block">
					<LuSearch
						aria-hidden="true"
						className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#8b8b9e]"
					/>
					<input
						aria-label="Buscar cartão"
						autoComplete="off"
						className="h-10 w-full rounded-xl border border-white/8 bg-white/4 pr-9 pl-9 text-[13px] text-[#f4f4f8] outline-none placeholder:text-[#6b6b7e] focus:border-[oklch(0.7_0.18_285/.6)]"
						onChange={event => setSearch(event.currentTarget.value)}
						onKeyDown={event => {
							if (event.key === "Escape" && search) {
								event.stopPropagation();
								setSearch("");
							}
						}}
						placeholder="Buscar por nome, banco ou final"
						type="text"
						value={search}
					/>
					{search ? (
						<button
							aria-label="Limpar busca"
							className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#8b8b9e] transition-colors hover:bg-white/8 hover:text-white"
							onClick={() => setSearch("")}
							type="button"
						>
							<LuX aria-hidden="true" className="size-3.5" />
						</button>
					) : null}
				</span>
			) : null}
			{loading ? (
				<div className="flex flex-1 items-center justify-center">
					<span
						className="w-full max-w-[300px]"
						style={{ ...shimmer, borderRadius: 16, height: STACK_CARD_HEIGHT }}
					/>
				</div>
			) : count && !shown ? (
				<div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
					<p className="m-0 text-sm font-semibold text-[#f4f4f8]">Nenhum cartão encontrado</p>
					<p className="m-0 text-xs text-[#8b8b9e]">
						Tente outro nome, banco ou os 4 últimos dígitos.
					</p>
					<button
						className="h-8 cursor-pointer rounded-[10px] border border-white/12 bg-white/5 px-3 text-xs font-semibold text-[#e4e4ee] transition-colors hover:border-white/30"
						onClick={() => setSearch("")}
						type="button"
					>
						Limpar busca
					</button>
				</div>
			) : count ? (
				<div className="flex flex-1 flex-col justify-center gap-3.5">
					<div
						className="relative mx-auto w-full max-w-[300px]"
						style={{ height: `calc(${STACK_CARD_HEIGHT}px + var(--peek) * ${order.length - 1})` }}
					>
						{order.map((index, depth) => {
							const card = visible[index]!;
							const brand = accountBrand(accounts.get(card.financialAccountId));
							const currency = card.currency ?? "BRL";
							const bill = currentBill(card);
							return (
								<button
									aria-label={label(card)}
									className="absolute inset-x-0 cursor-pointer rounded-2xl border-0 p-0 text-left [--lift:0px] hover:[--lift:-6px]"
									key={card.id}
									onClick={() => setFrontId(card.id)}
									style={{
										top: `calc(var(--peek) * ${depth})`,
										transform: `translateY(var(--lift)) scale(${1 - (order.length - 1 - depth) * 0.025})`,
										transition: "top .45s cubic-bezier(.34,1.3,.64,1),transform .25s",
										zIndex: depth + 1,
									}}
									type="button"
								>
									<CardFace
										art={brand.cardArt}
										bank={brand.label || label(card)}
										className="w-full"
										digits={card.lastFourDigits}
										footer={
											<span className="flex items-end justify-between gap-2">
												<span className="flex min-w-0 flex-col gap-0.5">
													<span className="truncate text-[10px] font-semibold text-white/70">
														{bill.closed ? "Fatura fechada" : "Fatura prevista"}
													</span>
													<span
														className="text-[13px] font-extrabold text-white tabular-nums"
														style={money}
													>
														{formatAmount(String(bill.amount), currency)}
													</span>
												</span>
												<span className="flex flex-col gap-0.5 text-right">
													<span className="text-[10px] font-semibold text-white/70">
														Disponível
													</span>
													<span
														className="text-[13px] font-extrabold whitespace-nowrap text-white tabular-nums"
														style={money}
													>
														{formatAmount(
															String(card.limit.availableLimit),
															currency,
														)}
													</span>
												</span>
											</span>
										}
										network={asCardNetwork(card.cardNetwork)}
										size="stack"
										style={{
											boxShadow:
												"inset 0 1px 0 rgba(255,255,255,.22),0 -6px 18px -8px rgba(0,0,0,.7),0 14px 28px -14px rgba(0,0,0,.9)",
											height: STACK_CARD_HEIGHT,
										}}
									/>
								</button>
							);
						})}
					</div>
					{shown > 1 ? (
						<div className="flex flex-wrap items-center justify-center gap-1.5">
							{visible.map((card, index) => (
								<button
									aria-current={index === front}
									aria-label={label(card)}
									className="h-2 cursor-pointer rounded-full border-0 p-0 transition-[width,background] duration-300"
									key={card.id}
									onClick={() => setFrontId(card.id)}
									style={{
										background:
											index === front ? "oklch(0.7 0.18 285)" : "rgba(255,255,255,.18)",
										width: index === front ? 22 : 8,
									}}
									title={label(card)}
									type="button"
								/>
							))}
						</div>
					) : null}
					{search.trim() ? (
						<p className="m-0 -mt-1 text-center text-xs text-[#8b8b9e]">
							{shown} de {count} {shown === 1 ? "cartão encontrado" : "cartões encontrados"}
							{shown > STACK_SIZE ? " · toque nos pontos para trocar" : ""}
						</p>
					) : count > STACK_SIZE ? (
						<p className="m-0 -mt-1 text-center text-xs text-[#8b8b9e]">
							Mostrando {order.length} de {count} · toque nos pontos para trocar
						</p>
					) : null}
				</div>
			) : (
				<div className="flex flex-1 items-center justify-center">
					<button
						className="flex aspect-[1.586] w-full max-w-[280px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[18px] border-2 border-dashed border-[oklch(0.7_0.18_285/.45)] bg-[oklch(0.55_0.21_285/.06)] transition-[background,border-color,transform] duration-250 hover:-translate-y-0.5 hover:border-[oklch(0.75_0.18_285/.8)] hover:bg-[oklch(0.55_0.21_285/.14)]"
						onClick={onAddCard}
						type="button"
					>
						<span className="flex size-9 items-center justify-center rounded-full bg-[oklch(0.55_0.21_285/.22)] text-white">
							<LuPlus aria-hidden="true" className="size-[18px]" strokeWidth={2.4} />
						</span>
						<span className="text-[13px] font-bold text-[#f4f4f8]">Cadastrar cartão</span>
					</button>
				</div>
			)}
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
