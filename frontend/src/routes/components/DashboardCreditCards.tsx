import { Link } from "@tanstack/react-router";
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
import { Skeleton } from "@/components/ui/Skeleton";
import { useUrlModalSelection } from "@/hooks/use-url-modal-selection";
import type { Dashboard } from "@/lib/api";
import { getCreditCardDisplayName } from "@/lib/credit-card";
import { createCurrencyFormatter } from "@/lib/format-currency";
import { dashboardRowClass, dashboardStagger } from "./dashboard-motion";
import { DashboardEmptyList } from "./DashboardEmptyList";
import { DashboardListCard } from "./DashboardListCard";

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
	const rows = (items: typeof ordered) =>
		items.map((card, index) => (
			<div className={`${dashboardRowClass} ${ownerStripe(card)}`} key={card.id}>
				<span
					aria-hidden="true"
					className="from-primary relative flex h-9 w-12 shrink-0 overflow-hidden rounded-lg bg-linear-to-br to-violet-800 shadow-sm"
				>
					<span className="absolute inset-0 bg-[radial-gradient(120%_90%_at_0%_0%,rgb(255_255_255/0.3),transparent_50%)]" />
					<span className="absolute top-2 left-1.5 h-2 w-3 rounded-[2px] bg-linear-to-br from-amber-200 to-amber-500" />
					<LuCreditCard
						className="absolute right-1 bottom-1 size-3.5 text-white/70"
						style={dashboardStagger(index)}
					/>
				</span>
				<div className="min-w-0 flex-1">
					<p className="flex min-w-0 items-center gap-2 text-sm font-semibold">
						<InstitutionLogo
							className="text-muted-foreground size-4 shrink-0"
							fallback={LuCreditCard}
							logoUrl={card.institutionLogoUrl}
						/>
						<span className="truncate">{getName(card)}</span>
					</p>
					{isForeign(card) ? (
						<OwnerBadge access={card.access} className="mt-1" ownerId={card.ownerId} />
					) : (
						<p className="text-muted-foreground text-xs">
							{totalLimit > 0
								? Math.round((Math.max(0, card.availableLimit) / totalLimit) * 100)
								: 0}
							% do total
						</p>
					)}
				</div>
				<div className="shrink-0 space-y-0.5 text-right">
					<p className="text-muted-foreground text-xs">Limite disponível</p>
					<p className="z-money text-sm font-bold tabular-nums">
						<PreferredMoneyAmount
							values={[{ amount: card.availableLimit, currency: card.currency ?? "BRL" }]}
						/>
					</p>
				</div>
			</div>
		));
	return (
		<>
			<DashboardListCard
				action={
					<Button
						className="cursor-pointer"
						onClick={() => setOpen(true)}
						size="sm"
						variant="outline"
					>
						Ver todos <LuArrowRight />
					</Button>
				}
				description={
					loading
						? "Limite disponível"
						: totalAvailableCredit == null
							? "Conversão indisponível"
							: `Limite disponível: ${currency.format(totalAvailableCredit)}`
				}
				icon={LuCreditCard}
				index={7}
				title="Limites dos cartões"
			>
				<div className="space-y-2">
					{loading ? (
						[1, 2].map(item => (
							<div className={dashboardRowClass} key={item}>
								<Skeleton className="h-9 w-12 shrink-0 rounded-lg" />
								<div className="flex-1 space-y-1.5">
									<Skeleton className="h-4 w-32 max-w-[60%]" />
									<Skeleton className="h-3 w-16" />
								</div>
								<Skeleton className="h-9 w-24" />
							</div>
						))
					) : (
						<>
							{ordered.length > 0 && (
								<div className="flex h-2.5 gap-1 pb-1" role="presentation">
									{ordered.slice(0, 6).map((card, index) => (
										<div
											className="dash-grow bg-primary h-full min-w-1.5 rounded-full"
											key={card.id}
											style={{
												...dashboardStagger(index),
												flexGrow: Math.max(card.availableLimit, totalLimit * 0.03),
												opacity: 1 - index * 0.14,
											}}
										/>
									))}
								</div>
							)}
							{rows(ordered.slice(0, 4))}
						</>
					)}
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
							<div className="space-y-3 pr-3">{rows(ordered)}</div>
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
