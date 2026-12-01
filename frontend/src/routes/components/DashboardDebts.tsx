import { Link } from "@tanstack/react-router";
import { LuArrowRight, LuHandshake } from "react-icons/lu";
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
import { compareDebtPersonNames } from "@/lib/debt-split";
import { formatAssetAmount } from "@/lib/format-currency";
import { dashboardRowClass } from "./dashboard-motion";
import { DashboardEmptyList } from "./DashboardEmptyList";
import { DashboardListCard } from "./DashboardListCard";

const mobilePreviewLimit = 4;
const desktopPreviewLimit = 5;

export function DashboardDebts({
	debts,
	currencyCode = "BRL",
}: {
	debts: NonNullable<Dashboard["debts"]>;
	currencyCode?: string;
}) {
	const displayAmount = (amount: number | null) =>
		amount === null ? "Conversão indisponível" : formatAssetAmount(amount, currencyCode);
	const [panel, setPanel] = useUrlModalSelection("panel");
	const open = panel === "debts";
	const setOpen = (open: boolean) => setPanel(open ? "debts" : null);
	const people = debts.people.toSorted((left, right) => {
		if (left.balance === null || right.balance === null) {
			if (left.balance === right.balance) return compareDebtPersonNames(left.name, right.name);
			return left.balance === null ? -1 : 1;
		}
		const leftIsPayable = left.balance < 0;
		const rightIsPayable = right.balance < 0;
		if (leftIsPayable !== rightIsPayable) return leftIsPayable ? -1 : 1;
		const balanceOrder = leftIsPayable ? left.balance - right.balance : right.balance - left.balance;
		return balanceOrder || compareDebtPersonNames(left.name, right.name);
	});
	const rows = (items: typeof people, isPreview = false) =>
		items.map((person, index) => (
			<div
				className={`${dashboardRowClass} ${
					isPreview && index >= desktopPreviewLimit
						? "hidden"
						: isPreview && index >= mobilePreviewLimit
							? "hidden lg:flex"
							: ""
				}`}
				key={person.id}
			>
				<span
					aria-hidden="true"
					className={`flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
						person.balance === null
							? "bg-muted text-muted-foreground"
							: person.balance >= 0
								? "bg-emerald-500/15 text-emerald-500"
								: "bg-rose-500/15 text-rose-500"
					}`}
				>
					{person.name.trim().charAt(0).toUpperCase()}
				</span>
				<div className="min-w-0 flex-1">
					<p className="truncate text-sm font-semibold">{person.name}</p>
					<p className="text-muted-foreground text-xs">
						{person.balance === null
							? "Conversão indisponível"
							: person.balance >= 0
								? "Te deve"
								: "Você deve"}
					</p>
				</div>
				<strong
					className={`z-money shrink-0 text-sm tabular-nums ${person.balance === null ? "text-muted-foreground" : person.balance >= 0 ? "text-emerald-500" : "text-rose-500"}`}
				>
					{displayAmount(person.balance === null ? null : Math.abs(person.balance))}
				</strong>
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
						Ver todas
					</Button>
				}
				description="Acertos em aberto com outras pessoas"
				icon={LuHandshake}
				index={9}
				title="Dívidas"
			>
				{people.length > 0 && (
					<div className="grid grid-cols-3 gap-2">
						{[
							{ label: "A receber", tone: "text-emerald-500", value: debts.owedToMe },
							{ label: "A pagar", tone: "text-rose-500", value: debts.iOwe },
							{ label: "Líquido", tone: "", value: debts.net },
						].map(item => (
							<div className="bg-muted/30 min-w-0 rounded-xl border px-3 py-2" key={item.label}>
								<p className="text-muted-foreground text-[0.7rem]">{item.label}</p>
								<p className={`z-money truncate text-sm font-bold tabular-nums ${item.tone}`}>
									{displayAmount(item.value === null ? null : Math.abs(item.value))}
								</p>
							</div>
						))}
					</div>
				)}
				<div className="space-y-2">
					{rows(people, true)}
					{!people.length && (
						<DashboardEmptyList
							description="Divida despesas com outras pessoas e acompanhe quem deve a quem."
							icon={LuHandshake}
							title="Nenhuma dívida em aberto"
						/>
					)}
				</div>
			</DashboardListCard>
			<Dialog onOpenChange={setOpen} open={open} url={{ parameter: "panel", value: "debts" }}>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>Dívidas em aberto</DialogTitle>
						<DialogDescription>
							<span className="block">A receber: {displayAmount(debts.owedToMe)}</span>
							<span className="block">A pagar: {displayAmount(debts.iOwe)}</span>
							<span className="block">
								Líquido {debts.net === null ? "" : debts.net < 0 ? "a pagar" : "a receber"}:{" "}
								{displayAmount(debts.net === null ? null : Math.abs(debts.net))}
							</span>
						</DialogDescription>
					</DialogHeader>
					<DialogBody>
						<div>
							<div className="space-y-3">{rows(people)}</div>
						</div>
					</DialogBody>
					<DialogFooter>
						<Button asChild className="cursor-pointer" variant="outline">
							<Link to="/debts">
								Gerenciar dívidas <LuArrowRight />
							</Link>
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
