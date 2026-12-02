import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LuArrowRight, LuCreditCard } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { InstitutionLogo } from "@/components/institution-logo";
import { isForeign, OwnerBadge, useOwnerStripe } from "@/components/sharing";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import type { Dashboard } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { DashboardEmptyList } from "./DashboardEmptyList";
import {
	dashboardListButtonClass,
	DashboardListCard,
	DashboardListSkeleton,
	dashboardMoneyStyle,
} from "./DashboardListCard";

const cardColors = ["#b45cff", "#3b82f6", "#ff8a1f"];
const cardGradients = [
	"radial-gradient(120% 90% at 100% 0%,oklch(0.5 0.26 305),transparent 60%),linear-gradient(150deg,#2a0b45,#0d0616 70%)",
	"linear-gradient(140deg,oklch(0.58 0.2 255),oklch(0.38 0.17 262) 75%)",
	"linear-gradient(140deg,oklch(0.78 0.2 60),oklch(0.65 0.24 40) 75%)",
];

export function DashboardCreditCards({
	creditCards = [],
	totalAvailableCredit,
	currencyCode = "BRL",
	loading = false,
}: Partial<Pick<Dashboard, "creditCards" | "totalAvailableCredit">> & {
	currencyCode?: string;
	loading?: boolean;
}) {
	const ownerStripe = useOwnerStripe();
	const currency = createCurrencyFormatter(currencyCode);
	const [panel, setPanel] = useUrlModalSelection("panel");
	const open = panel === "cards";
	const setOpen = (open: boolean) => setPanel(open ? "cards" : null);
	const getName = (card: Dashboard["creditCards"][number]) =>
		getCreditCardDisplayName({ accountName: card.name, institutionName: card.institutionName });
	const ordered = creditCards.toSorted((left, right) => right.availableLimit - left.availableLimit);
	const totalLimit = ordered.reduce((sum, card) => sum + Math.max(0, card.availableLimit), 0);
	const [selected, setSelected] = useState<string | null>(null);
	const selectedCard = ordered.find(card => card.id === selected) ?? null;
	const percent = (card: Dashboard["creditCards"][number]) =>
		totalLimit > 0 ? Math.round((Math.max(0, card.availableLimit) / totalLimit) * 100) : 0;
	const rows = (items: typeof ordered, interactive = true) =>
		items.map(card => {
			const index = ordered.indexOf(card);
			const on = selected === card.id;
			const dim = selected !== null && !on;
			const content = (
				<>
					<span
						aria-hidden="true"
						className="relative h-[38px] w-[58px] shrink-0 rounded-lg border border-[rgba(255,255,255,.2)]"
						style={{
							background: cardGradients[index % cardGradients.length],
							boxShadow: "0 8px 16px -8px rgba(0,0,0,.8)",
							transform: on ? "rotate(-6deg) scale(1.08)" : "none",
							transition: "transform .5s cubic-bezier(.34,1.56,.64,1)",
						}}
					>
						<span
							className="absolute inset-0 rounded-[inherit]"
							style={{
								background:
									"radial-gradient(120% 90% at 0% 0%,rgba(255,255,255,.3),transparent 50%)",
							}}
						/>
						<span
							className="absolute top-2 left-[7px] h-2 w-[11px] rounded-[2px]"
							style={{ background: "linear-gradient(135deg,#ffe9a3,#e0b23a)" }}
						/>
					</span>
					<span className="flex min-w-0 flex-1 flex-col gap-[3px] text-left">
						<span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-[#f4f4f8]">
							<InstitutionLogo
								className="size-4 shrink-0 text-[#8b8b9e]"
								fallback={LuCreditCard}
								logoUrl={card.institutionLogoUrl}
							/>
							<span className="truncate">{getName(card)}</span>
						</span>
						{isForeign(card) ? (
							<OwnerBadge access={card.access} ownerId={card.ownerId} />
						) : (
							<span className="text-xs text-[#8b8b9e]">
								{card.institutionName ?? "Cartão de crédito"}
							</span>
						)}
					</span>
					<span className="flex flex-col items-end gap-[3px]">
						<strong
							className="text-sm font-bold text-[#f4f4f8] tabular-nums"
							style={dashboardMoneyStyle}
						>
							<PreferredMoneyAmount
								values={[{ amount: card.availableLimit, currency: card.currency ?? "BRL" }]}
							/>
						</strong>
						<span
							className="text-[11px] font-semibold"
							style={{
								color: on ? cardColors[index % cardColors.length] : "#8b8b9e",
								transition: "color .3s",
							}}
						>
							{percent(card)}% do total
						</span>
					</span>
				</>
			);
			const style = {
				background: on ? "rgba(255,255,255,.07)" : "rgba(255,255,255,.03)",
				borderColor: on ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.06)",
				opacity: dim ? 0.5 : 1,
				transition: "background .3s, border-color .3s, opacity .3s",
			};
			const className = `flex w-full items-center gap-3.5 rounded-2xl border px-3 py-2.5 ${ownerStripe(card)}`;
			return interactive ? (
				<button
					aria-pressed={on}
					className={`${className} cursor-pointer`}
					key={card.id}
					onClick={() => setSelected(on ? null : card.id)}
					style={style}
					type="button"
				>
					{content}
				</button>
			) : (
				<div className={className} key={card.id} style={style}>
					{content}
				</div>
			);
		});
	return (
		<>
			<DashboardListCard
				action={
					<button className={dashboardListButtonClass} onClick={() => setOpen(true)} type="button">
						Ver todos <LuArrowRight aria-hidden="true" size={14} />
					</button>
				}
				description={
					selectedCard
						? `${getName(selectedCard)} · Limite disponível`
						: "Limite disponível em todos os cartões"
				}
				icon={LuCreditCard}
				title="Limites dos cartões"
			>
				{(loading || ordered.length > 0) && (
					<div className="flex flex-col gap-3">
						<p
							className="m-0 text-[30px] font-extrabold tracking-[-0.03em] text-[#f4f4f8] tabular-nums"
							style={{
								filter: "var(--zb)",
								transition: "filter .55s cubic-bezier(.22,.8,.3,1)",
							}}
						>
							{loading ? (
								<DashboardListSkeleton height={30} width={170} />
							) : selectedCard ? (
								<PreferredMoneyAmount
									values={[
										{
											amount: selectedCard.availableLimit,
											currency: selectedCard.currency ?? "BRL",
										},
									]}
								/>
							) : totalAvailableCredit == null ? (
								"Conversão indisponível"
							) : (
								currency.format(totalAvailableCredit)
							)}
						</p>
						<div className="flex h-3 gap-1">
							{loading
								? [0, 1, 2].map(item => (
										<DashboardListSkeleton
											height="100%"
											key={item}
											radius={99}
											style={{ flex: "1 1 0" }}
										/>
									))
								: ordered.map((card, index) => {
										const on = selected === card.id;
										return (
											<button
												aria-label={getName(card)}
												className="cursor-pointer rounded-full border-0 p-0"
												key={card.id}
												onClick={() => setSelected(on ? null : card.id)}
												style={{
													background: cardColors[index % cardColors.length],
													flex: `${Math.max(card.availableLimit, totalLimit * 0.03, 1)} 1 0`,
													opacity: selected !== null && !on ? 0.25 : 1,
													transform: on ? "scaleY(1.35)" : "none",
													transition:
														"opacity .35s, transform .35s cubic-bezier(.34,1.56,.64,1)",
												}}
												type="button"
											/>
										);
									})}
						</div>
					</div>
				)}
				<div className="flex flex-col gap-2">
					{loading
						? [1, 2, 3].map(item => (
								<div
									className="flex w-full items-center gap-3.5 rounded-2xl border border-[rgba(255,255,255,.06)] bg-[rgba(255,255,255,.03)] px-3 py-2.5"
									key={item}
								>
									<DashboardListSkeleton
										height={38}
										radius={8}
										style={{ flexShrink: 0 }}
										width={58}
									/>
									<span className="flex min-w-0 flex-1 flex-col gap-[3px]">
										<span>
											<DashboardListSkeleton width={120} />
										</span>
										<span>
											<DashboardListSkeleton height="0.7em" width={70} />
										</span>
									</span>
									<span className="flex flex-col items-end gap-[3px]">
										<DashboardListSkeleton width={80} />
										<DashboardListSkeleton height="0.7em" width={50} />
									</span>
								</div>
							))
						: rows(ordered.slice(0, 4))}
					{!loading && !ordered.length && (
						<DashboardEmptyList
							action={{ label: "Cadastrar cartão", to: "/credit-cards" }}
							description="Cadastre um cartão para acompanhar limites, faturas e compras parceladas."
							icon={LuCreditCard}
							title="Nenhum cartão cadastrado"
						/>
					)}
				</div>
			</DashboardListCard>
			<Dialog onOpenChange={setOpen} open={open} url={{ parameter: "panel", value: "cards" }}>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>Todos os cartões</DialogTitle>
						<DialogDescription>
							Cartões ocultos continuam visíveis aqui, mas ficam fora do limite consolidado.
						</DialogDescription>
					</DialogHeader>
					<DialogBody>
						<div>
							<div className="space-y-3 pr-3">{rows(ordered, false)}</div>
						</div>
					</DialogBody>
					<DialogFooter>
						<Button asChild className="cursor-pointer" variant="outline">
							<Link to="/credit-cards">
								Abrir faturas <LuArrowRight />
							</Link>
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
