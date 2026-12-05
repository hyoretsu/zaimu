import { Link } from "@tanstack/react-router";
import { LuArrowRight, LuCreditCard } from "react-icons/lu";
import { PreferredMoneyAmount } from "@/components/currency/PreferredMoneyAmount";
import { InstitutionLogo } from "@/components/institution-logo";
import { isForeign, OwnerBadge, useOwnerStripe } from "@/components/sharing";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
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
	const rows = (items: typeof ordered) =>
		items.map(card => (
			<div
				className={`flex items-start justify-between gap-5 rounded-xl border p-3 ${ownerStripe(card)}`}
				key={card.id}
			>
				<div className="min-w-0">
					<p className="flex min-w-0 items-center gap-2 font-medium">
						<InstitutionLogo
							className="text-muted-foreground size-5 shrink-0"
							fallback={LuCreditCard}
							logoUrl={card.institutionLogoUrl}
						/>
						<span className="truncate">{getName(card)}</span>
					</p>
					{isForeign(card) && (
						<OwnerBadge access={card.access} className="mt-1" ownerId={card.ownerId} />
					)}
				</div>
				<div className="shrink-0 space-y-1 text-right text-xs">
					<p className="text-muted-foreground">Limite disponível</p>
					<p className="text-sm font-semibold tabular-nums">
						<PreferredMoneyAmount
							values={[{ amount: card.availableLimit, currency: card.currency ?? "BRL" }]}
						/>
					</p>
				</div>
			</div>
		));
	return (
		<>
			<Card>
				<CardHeader className="flex flex-wrap items-center justify-between">
					<CardTitle className="flex items-center gap-2">
						<LuCreditCard className="text-primary" /> Limites dos cartões
					</CardTitle>
					<ActionGroup className="ml-auto">
						<Button
							className="cursor-pointer"
							onClick={() => setOpen(true)}
							size="sm"
							variant="outline"
						>
							Ver todos <LuArrowRight />
						</Button>
					</ActionGroup>
				</CardHeader>
				<CardContent className="space-y-3">
					{loading ? (
						<>
							<Skeleton className="h-5 w-48 max-w-full" />
							{[1, 2].map(item => (
								<div
									className="flex items-start justify-between gap-5 rounded-xl border p-3"
									key={item}
								>
									<Skeleton className="h-5 w-36 max-w-[50%]" />
									<Skeleton className="h-9 w-24" />
								</div>
							))}
						</>
					) : (
						<p className="text-muted-foreground text-sm font-semibold">
							Limite disponível:{" "}
							{totalAvailableCredit == null
								? "Conversão indisponível"
								: currency.format(totalAvailableCredit)}
						</p>
					)}
					{rows(ordered.slice(0, 4))}
					{!loading && !ordered.length && (
						<p className="text-muted-foreground text-sm">Nenhum cartão cadastrado.</p>
					)}
				</CardContent>
			</Card>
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
