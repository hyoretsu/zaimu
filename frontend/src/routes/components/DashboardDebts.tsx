import { Link } from "@tanstack/react-router";
import { LuArrowRight, LuHandshake, LuUsers } from "react-icons/lu";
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
import { DashboardEmptyList } from "./DashboardEmptyList";
import {
	dashboardListButtonClass,
	DashboardListCard,
	dashboardListRowClass,
	DashboardListSkeleton,
	dashboardMoneyStyle,
} from "./DashboardListCard";

const mobilePreviewLimit = 4;
const desktopPreviewLimit = 5;

const emptyDebts: NonNullable<Dashboard["debts"]> = { iOwe: 0, net: 0, owedToMe: 0, people: [] };

export function DashboardDebts({
	debts: debtsProp,
	currencyCode = "BRL",
	loading = false,
}: {
	debts?: Dashboard["debts"];
	currencyCode?: string;
	loading?: boolean;
}) {
	const debts = debtsProp ?? emptyDebts;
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
				className={`${dashboardListRowClass} ${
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
					className="flex size-[38px] shrink-0 items-center justify-center rounded-full border border-[rgba(255,255,255,.1)] text-xs font-bold text-white"
					style={{
						background:
							person.balance === null || person.balance >= 0
								? "rgba(34,227,154,.16)"
								: "rgba(255,77,109,.16)",
					}}
				>
					{person.name
						.trim()
						.split(/\s+/)
						.map(word => word.charAt(0))
						.join("")
						.toUpperCase()}
				</span>
				<div className="min-w-0 flex-1">
					<p className="m-0 truncate text-sm font-semibold text-[#f4f4f8]">{person.name}</p>
					<p className="mt-0.5 mb-0 text-xs text-[#8b8b9e]">
						{person.balance === null
							? "Conversão indisponível"
							: person.balance >= 0
								? "Te deve"
								: "Você deve"}
					</p>
				</div>
				<strong
					className="shrink-0 text-sm font-bold tabular-nums"
					style={{
						...dashboardMoneyStyle,
						color:
							person.balance === null ? "#8b8b9e" : person.balance >= 0 ? "#22e39a" : "#ff4d6d",
					}}
				>
					{displayAmount(person.balance === null ? null : Math.abs(person.balance))}
				</strong>
			</div>
		));
	return (
		<>
			<DashboardListCard
				action={
					<button className={dashboardListButtonClass} onClick={() => setOpen(true)} type="button">
						Ver todas
					</button>
				}
				description="Acertos em aberto com outras pessoas"
				icon={LuHandshake}
				title="Dívidas"
			>
				{(loading || people.length > 0) && (
					<div className="grid grid-cols-3 gap-2">
						{[
							{ color: "#22e39a", label: "A receber", value: debts.owedToMe },
							{ color: "#ff4d6d", label: "A pagar", value: debts.iOwe },
							{
								color: "#f4f4f8",
								label: debts.net < 0 ? "Líquido a pagar" : "Líquido a receber",
								value: debts.net,
							},
						].map(item => (
							<div
								className="min-w-0 rounded-[14px] border border-[rgba(255,255,255,.06)] bg-[rgba(255,255,255,.03)] px-3 py-2.5"
								key={item.label}
							>
								<p className="m-0 text-[11px] text-[#8b8b9e]">{item.label}</p>
								<p
									className="mt-1 mb-0 truncate text-[15px] font-bold tabular-nums"
									style={{ ...dashboardMoneyStyle, color: item.color }}
								>
									{loading ? (
										<DashboardListSkeleton width={60} />
									) : (
										displayAmount(item.value === null ? null : Math.abs(item.value))
									)}
								</p>
							</div>
						))}
					</div>
				)}
				<div className="flex flex-col gap-1.5">
					{loading &&
						[1, 2, 3].map(item => (
							<div className={dashboardListRowClass} key={item}>
								<DashboardListSkeleton
									height={38}
									radius="50%"
									style={{ flexShrink: 0 }}
									width={38}
								/>
								<div className="min-w-0 flex-1">
									<p className="m-0">
										<DashboardListSkeleton width={110} />
									</p>
									<p className="mt-0.5 mb-0">
										<DashboardListSkeleton height="0.7em" width={60} />
									</p>
								</div>
								<DashboardListSkeleton width={60} />
							</div>
						))}
					{!loading && rows(people, true)}
					{!loading && !people.length && (
						<DashboardEmptyList
							description="Divida despesas com outras pessoas e acompanhe quem deve a quem."
							icon={LuUsers}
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
