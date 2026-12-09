import type { ReactNode } from "react";
import { LuCalendarClock, LuPlus, LuReceiptText } from "react-icons/lu";
import { CardFace } from "@/components/credit-cards";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { isForeign, OwnerBadge } from "@/components/sharing";
import { formatAmount } from "@/components/transactions/NewTransactionDialog/amount-format";
import { cardProductLabel } from "@/components/transactions/NewTransactionDialog/card-face";
import { ACCENT } from "@/components/transactions/NewTransactionDialog/transaction-kinds";
import { accountBrand } from "@/components/transactions/NewTransactionDialog/use-account-options";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip";
import { useIncomingShares } from "@/hooks/use-data-shares";
import type { CreditCard, FinancialAccount } from "@/lib/api";
import { asCardNetwork } from "@/lib/card-network";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { formatLocalDate, getLocalDateKey } from "@/lib/date";
import { useCurrencyStore } from "@/stores/currency";
import { PendingRefundReviews } from "./PendingRefundReviews";

/** Amounts that blur when the user hides values (vars set on `<html>`). */
const money = { filter: "var(--zb)", opacity: "var(--zo)" };

/** Restyles the shared management buttons (transfer, edit, hide, delete) as the tile's compact icon row. */
const actionRow =
	"flex shrink-0 flex-wrap justify-end gap-1 [&_[data-slot=button]]:size-[30px] [&_[data-slot=button]]:rounded-[9px] [&_[data-slot=button]]:border-white/8 [&_[data-slot=button]]:bg-transparent [&_[data-slot=button]]:text-[#a3a3b4] [&_[data-slot=button]]:shadow-none [&_[data-slot=button]:hover]:bg-white/6 [&_[data-slot=button]:hover]:text-white [&_[data-slot=button]_svg]:size-3.5 [&_[data-variant=destructive]]:border-[rgba(255,138,150,.22)] [&_[data-variant=destructive]]:bg-[rgba(255,138,150,.08)] [&_[data-variant=destructive]]:text-[#ff9aa6]";

const statTile = "rounded-[14px] border px-3 py-2.5";

/** Wallet tile of a card: card face, limit usage, current statement and its actions. */
export function CreditCardOverviewCard({
	account,
	card,
	onAddPurchase,
	onViewStatements,
	managementActions,
}: {
	/** The card's financial account, for the institution brand. */
	account?: FinancialAccount;
	card: CreditCard;
	onAddPurchase: () => void;
	onViewStatements: () => void;
	managementActions?: ReactNode;
}) {
	const shares = useIncomingShares();
	const userCurrency = useCurrencyStore(state => state.currency);
	const currencyCode = card.currency ?? "BRL";
	const readOnly = card.access === "VIEW";
	const shared = card.access !== undefined && card.access !== "OWNER";
	const statement = card.currentStatement;
	const currentBill = Math.max(0, statement?.balanceAmount ?? 0);
	const statementClosed = Boolean(statement && statement.statementDate.slice(0, 10) <= getLocalDateKey());
	const limit = card.limit;
	const percent =
		limit.effectiveLimit > 0 ? Math.min(100, (limit.usedLimit / limit.effectiveLimit) * 100) : 0;
	const brand = accountBrand(account);
	const title = getCreditCardDisplayName(card);
	const bank = brand.label || account?.institution?.name || "Cartão";
	const product = cardProductLabel({
		bank,
		currency: card.currency,
		name: title,
		owner: isForeign(card)
			? (shares.find(share => share.ownerId === card.ownerId)?.ownerName ?? null)
			: null,
		userCurrency,
	});

	return (
		<article className="flex min-w-0 flex-col gap-3 rounded-[22px] border border-white/6 bg-white/3 p-3">
			<CardFace
				amount={<span style={money}>{formatAmount(String(limit.availableLimit), currencyCode)}</span>}
				amountLabel="Disponível"
				art={brand.cardArt}
				bank={bank}
				className="aspect-[1.586] w-full"
				digits={card.lastFourDigits}
				network={asCardNetwork(card.cardNetwork)}
				product={product}
				size="md"
			/>
			<div className="flex items-center justify-between gap-2 px-0.5">
				<span className="flex min-w-0 flex-col gap-px">
					<span className="truncate text-sm font-bold text-[#f4f4f8]">{title}</span>
					<span className="text-[11px] text-[#8b8b9e]">
						Fecha dia {card.statementDay} · vence dia {card.dueDay}
					</span>
				</span>
				{managementActions ? <span className={actionRow}>{managementActions}</span> : null}
			</div>
			{shared ? (
				<span className="self-start">
					<OwnerBadge access={card.access ?? "OWNER"} ownerId={card.ownerId ?? ""} />
				</span>
			) : null}
			<PendingRefundReviews cardId={card.id} count={card.pendingRefundReviewCount ?? 0} />
			<div className="flex flex-col gap-2 px-0.5">
				<div className="flex justify-between text-xs">
					<span className="text-[#8b8b9e]">Limite utilizado</span>
					<strong className="text-[#f4f4f8]">{percent.toFixed(0)}%</strong>
				</div>
				<div
					aria-label="Limite utilizado"
					aria-valuemax={100}
					aria-valuemin={0}
					aria-valuenow={Math.round(percent)}
					className="h-1.5 overflow-hidden rounded-full bg-white/7"
					role="progressbar"
				>
					<div
						className="h-full rounded-full"
						style={{
							background:
								percent >= 75
									? "linear-gradient(90deg,#ff8a96,#ff4d6d)"
									: "linear-gradient(90deg,#a78bfa,#7c3aed)",
							transition: "width .6s cubic-bezier(.22,.8,.3,1)",
							width: `${percent}%`,
						}}
					/>
				</div>
			</div>
			<div className="grid grid-cols-2 gap-2">
				<div className={`${statTile} border-white/6 bg-white/4`}>
					<p className="m-0 text-[11px] text-[#8b8b9e]">
						{statementClosed ? "Fatura fechada" : "Fatura prevista"}
					</p>
					<p
						className="m-0 mt-[3px] text-[15px] font-extrabold text-white tabular-nums"
						style={money}
					>
						<PreferredMoneyAmount
							currency={currencyCode}
							values={[{ amount: currentBill, currency: currencyCode }]}
						/>
					</p>
				</div>
				<div className={`${statTile} border-[rgba(34,227,154,.18)] bg-[rgba(34,227,154,.07)]`}>
					<p className="m-0 text-[11px] text-[#8fe8c4]">Disponível</p>
					<p
						className="m-0 mt-[3px] text-[15px] font-extrabold text-[#22e39a] tabular-nums"
						style={money}
					>
						<PreferredMoneyAmount
							currency={currencyCode}
							values={[{ amount: limit.availableLimit, currency: currencyCode }]}
						/>
					</p>
				</div>
			</div>
			{card.securityDeposit != null ? (
				<div className={`${statTile} border-dashed border-white/10`}>
					<p className="m-0 text-[11px] text-[#8b8b9e]">Valor em garantia do limite</p>
					<p className="m-0 mt-[3px] text-sm font-bold text-[#f4f4f8] tabular-nums" style={money}>
						<PreferredMoneyAmount
							currency={currencyCode}
							values={[{ amount: card.securityDeposit, currency: currencyCode }]}
						/>
					</p>
				</div>
			) : null}
			<div className="mt-auto flex flex-col gap-3">
				{statement ? (
					<span className="flex items-center gap-[7px] px-0.5 text-xs text-[#a3a3b4]">
						<LuCalendarClock aria-hidden="true" className="size-3.5" />
						Vence em {formatLocalDate(statement.dueDate)}
					</span>
				) : null}
				<div className="grid grid-cols-2 gap-2">
					<button
						className="flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/4 text-[13px] font-semibold text-[#e4e4ee] transition-colors hover:border-white/28"
						onClick={onViewStatements}
						type="button"
					>
						<LuReceiptText aria-hidden="true" className="size-[15px]" />
						Ver faturas
					</button>
					{readOnly ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<span className="flex">
									<button
										className="flex h-10 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-white/10 text-[13px] font-bold text-white/55"
										disabled
										style={{ background: "oklch(0.55 0.21 285 / .3)" }}
										type="button"
									>
										<LuPlus
											aria-hidden="true"
											className="size-[15px]"
											strokeWidth={2.4}
										/>
										Registrar compra
									</button>
								</span>
							</TooltipTrigger>
							<TooltipContent>Somente leitura</TooltipContent>
						</Tooltip>
					) : (
						<button
							className="flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/22 text-[13px] font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,.25)]"
							onClick={onAddPurchase}
							style={{ background: ACCENT }}
							type="button"
						>
							<LuPlus aria-hidden="true" className="size-[15px]" strokeWidth={2.4} />
							Registrar compra
						</button>
					)}
				</div>
			</div>
		</article>
	);
}
