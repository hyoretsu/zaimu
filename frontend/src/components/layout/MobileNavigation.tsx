import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LuPlus } from "react-icons/lu";
import { CreateCreditCardDialog } from "@/components/credit-cards";
import { NewTransactionDialog } from "@/components/transactions";
import { HoverIcon } from "./HoverIcon";
import { type MobileTabId, type MobileTabRoutes, resolveMobileTabDestination } from "./mobile-tabs";
import { mobileNavigation } from "./navigation";

interface MobileNavigationProps {
	activeTab: MobileTabId;
	onReselect: (tabId: MobileTabId, staysOnScreen: boolean) => void;
	routes: MobileTabRoutes;
	searchByPath: Record<string, Record<string, unknown>>;
}

export function MobileNavigation({ activeTab, onReselect, routes, searchByPath }: MobileNavigationProps) {
	const [transactionOpen, setTransactionOpen] = useState(false);
	const [cardOpen, setCardOpen] = useState(false);
	// On the cards screen the main action registers a new card.
	const registersCard = activeTab === "creditCards";
	return (
		<div
			style={{
				alignItems: "center",
				bottom: "max(18px, calc(env(safe-area-inset-bottom) + 6px))",
				display: "flex",
				gap: 10,
				left: 12,
				position: "absolute",
				right: 12,
				zIndex: 40,
			}}
		>
			<nav
				aria-label="Navegação móvel"
				style={{
					alignItems: "center",
					backdropFilter: "blur(26px) saturate(1.5)",
					background: "rgba(20,20,28,.62)",
					border: "1px solid rgba(255,255,255,.1)",
					borderRadius: 24,
					boxShadow: "0 20px 40px -12px rgba(0,0,0,.8), inset 0 1px 0 rgba(255,255,255,.08)",
					display: "flex",
					flex: 1,
					justifyContent: "space-between",
					minWidth: 0,
					padding: 6,
					WebkitBackdropFilter: "blur(26px) saturate(1.5)",
				}}
			>
				{mobileNavigation.map(item => {
					const isActive = item.tabId === activeTab;
					const destination = resolveMobileTabDestination(routes, activeTab, item.tabId);
					return (
						<Link
							aria-current={isActive ? "page" : undefined}
							aria-label={item.label}
							key={item.tabId}
							onClick={event => {
								if (!isActive) return;
								const staysOnScreen = destination === routes[item.tabId];
								const hasSearch = Object.keys(searchByPath[destination] ?? {}).length > 0;
								if (staysOnScreen && !hasSearch) event.preventDefault();
								onReselect(item.tabId, staysOnScreen);
							}}
							resetScroll={false}
							search={isActive ? {} : (searchByPath[destination] ?? {})}
							style={{
								alignItems: "center",
								background: isActive ? "rgba(255,255,255,.09)" : "transparent",
								border: `1px solid ${isActive ? "rgba(255,255,255,.1)" : "transparent"}`,
								borderRadius: 18,
								boxSizing: "border-box",
								color: isActive ? "oklch(0.76 0.17 285)" : "#a3a3b4",
								display: "flex",
								flex: isActive ? "1 1 0%" : "0 0 42px",
								font: "inherit",
								fontSize: 13,
								fontWeight: 700,
								gap: 7,
								height: 46,
								justifyContent: "center",
								minWidth: isActive ? 0 : 42,
								overflow: "hidden",
								padding: isActive ? "0 10px" : 0,
								textDecoration: "none",
								transition: "all .3s cubic-bezier(.22,.8,.3,1)",
							}}
							to={destination}
						>
							<HoverIcon kind={item.motion}>
								<item.icon aria-hidden size={19} />
							</HoverIcon>
							{isActive && (
								<span className="min-w-0 truncate">
									{item.tabId === "overview" ? "Início" : item.label}
								</span>
							)}
						</Link>
					);
				})}
			</nav>
			<button
				aria-label={registersCard ? "Novo cartão" : "Nova transação"}
				onClick={() => (registersCard ? setCardOpen(true) : setTransactionOpen(true))}
				style={{
					alignItems: "center",
					backdropFilter: "blur(16px)",
					background: "oklch(0.55 0.21 285)",
					border: "1px solid rgba(255,255,255,.25)",
					borderRadius: 20,
					boxShadow: "inset 0 1px 0 rgba(255,255,255,.25)",
					color: "#fff",
					cursor: "pointer",
					display: "flex",
					flexShrink: 0,
					height: 58,
					justifyContent: "center",
					padding: 0,
					position: "relative",
					WebkitBackdropFilter: "blur(16px)",
					width: 58,
				}}
				type="button"
			>
				<LuPlus size={22} strokeWidth={2.4} />
			</button>
			<NewTransactionDialog onOpenChange={setTransactionOpen} open={transactionOpen} />
			<CreateCreditCardDialog onOpenChange={setCardOpen} open={cardOpen} />
		</div>
	);
}
