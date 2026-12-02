import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LuCreditCard, LuFileText, LuPlus, LuRepeat2, LuWalletCards } from "react-icons/lu";
import { catOutline } from "@/lib/cat-paths";
import { dashboardEntrance, dashboardMoney, useDashboardMobile, useEntered } from "./dashboard-motion";
import { DashboardPrivacyToggle } from "./DashboardPrivacyToggle";
import { dashboardShimmer, DashboardSkeleton } from "./DashboardSkeleton";

export interface BalancePart {
	color: string;
	label: string;
	value: number;
}

interface DashboardBalanceHeroProps {
	balance?: string;
	empty?: boolean;
	format: (value: number) => string;
	label: string;
	loading?: boolean;
	note?: string;
	onNewPurchase?: () => void;
	onNewTransaction?: () => void;
	parts?: BalancePart[];
}

const skeletonWidths = [102, 102, 94];

export function DashboardBalanceHero({
	balance,
	empty = false,
	format,
	label,
	loading = false,
	note,
	onNewPurchase,
	onNewTransaction,
	parts = [],
}: DashboardBalanceHeroProps) {
	const mobile = useDashboardMobile();
	const entered = useEntered();
	const total = parts.reduce((sum, part) => sum + Math.max(0, part.value), 0);
	const share = (value: number) => (total > 0 ? Math.max(0, value) / total : 0);
	return (
		<article
			aria-busy={loading}
			style={{
				animation: dashboardEntrance(0.1, 0.7),
				backdropFilter: "blur(32px) saturate(1.6)",
				background: "linear-gradient(160deg,rgba(255,255,255,.08),rgba(255,255,255,.025) 60%)",
				border: "1px solid rgba(255,255,255,.1)",
				borderRadius: 28,
				boxShadow: "inset 0 1px 0 rgba(255,255,255,.1),0 30px 60px -30px rgba(0,0,0,.95)",
				display: "flex",
				flexDirection: "column",
				gap: mobile ? 18 : 22,
				gridRow: mobile ? "auto" : "span 2",
				justifyContent: "space-between",
				lineHeight: "normal",
				overflow: "hidden",
				padding: mobile ? 20 : 26,
				position: "relative",
				WebkitBackdropFilter: "blur(32px) saturate(1.6)",
			}}
		>
			<div
				aria-hidden="true"
				style={{
					background: "oklch(0.55 0.14 285 / .1)",
					borderRadius: "50%",
					filter: "blur(80px)",
					height: 320,
					pointerEvents: "none",
					position: "absolute",
					right: -80,
					top: -120,
					width: 320,
				}}
			/>
			<svg
				aria-hidden="true"
				fill="none"
				style={{
					bottom: -50,
					pointerEvents: "none",
					position: "absolute",
					right: -60,
					stroke: "rgba(255,255,255,.12)",
					strokeWidth: "1.5px",
					transform: "rotate(-14deg)",
					width: 300,
				}}
				viewBox="0 0 445.41 322.16"
			>
				<path d={catOutline} vectorEffect="non-scaling-stroke" />
			</svg>
			<div className="relative flex items-center justify-between gap-3">
				<span
					className="inline-flex items-center gap-2 text-[14px] font-semibold whitespace-nowrap"
					style={{ color: "rgba(255,255,255,.9)" }}
				>
					<LuWalletCards aria-hidden="true" size={17} />
					{label}
				</span>
				<DashboardPrivacyToggle />
			</div>
			<div className="relative flex flex-col gap-2.5">
				<p
					style={{
						...dashboardMoney,
						color: "#fff",
						filter: "var(--zbh)",
						fontSize: mobile ? 34 : 42,
						fontVariantNumeric: "tabular-nums",
						fontWeight: 800,
						letterSpacing: "-0.035em",
						lineHeight: 1.3,
						margin: 0,
					}}
				>
					{loading ? <DashboardSkeleton width={102} /> : balance}
				</p>
				<span
					className="inline-flex items-center gap-1.5 self-start rounded-full border px-2.5 py-[5px] text-[12px] font-semibold"
					style={{
						background: "rgba(255,255,255,.12)",
						borderColor: "rgba(255,255,255,.16)",
						color: "rgba(255,255,255,.92)",
					}}
				>
					{loading ? (
						<DashboardSkeleton height="0.75em" width={130} />
					) : empty ? (
						"Adicione uma conta para começar"
					) : (
						note
					)}
				</span>
			</div>
			<div className="relative flex flex-col gap-3">
				<div className="flex h-2.5 gap-1">
					{(loading ? [0, 1, 2] : parts).map(part => {
						const segment = typeof part === "number" ? undefined : part;
						return (
							<div
								key={segment?.label ?? String(part)}
								style={
									segment && !empty
										? {
												background: segment.color,
												borderRadius: 99,
												flex: `${share(segment.value) * (entered ? 1 : 0) + 0.0001} 1 0`,
												transition: "flex .3s",
											}
										: {
												borderRadius: 99,
												flex: "1 1 0",
												...(loading
													? dashboardShimmer
													: { background: "rgba(255,255,255,.1)" }),
											}
								}
							/>
						);
					})}
				</div>
				<div className="flex flex-col gap-0.5">
					{(loading ? ["Em conta", "Renda fixa", "Renda variável"] : parts).map((part, index) => {
						const segment = typeof part === "string" ? undefined : part;
						const color = segment?.color ?? ["#38bdf8", "#ffd23f", "#a78bfa"][index];
						return (
							<div
								className="flex items-center gap-2.5 py-[7px]"
								key={segment?.label ?? String(part)}
								style={{ borderTop: "1px solid rgba(255,255,255,.1)" }}
							>
								<span
									style={{
										background: color,
										borderRadius: 4,
										flexShrink: 0,
										height: 10,
										width: 10,
									}}
								/>
								<span
									className="flex-1 text-[14px]"
									style={{ color: "rgba(255,255,255,.88)" }}
								>
									{segment?.label ?? String(part)}
								</span>
								<span
									className="text-[12px]"
									style={{
										color: "rgba(255,255,255,.6)",
										fontVariantNumeric: "tabular-nums",
									}}
								>
									{loading ? (
										<DashboardSkeleton width={28} />
									) : (
										`${Math.round(share(segment?.value ?? 0) * 100)}%`
									)}
								</span>
								<span
									className="text-right text-[14px] font-bold"
									style={{
										...dashboardMoney,
										color: "#fff",
										fontVariantNumeric: "tabular-nums",
										lineHeight: 1.3,
										minWidth: 104,
									}}
								>
									{loading ? (
										<DashboardSkeleton width={skeletonWidths[index]} />
									) : (
										format(segment?.value ?? 0)
									)}
								</span>
							</div>
						);
					})}
				</div>
			</div>
			{mobile && (
				<div className="relative grid grid-cols-4 gap-2 pt-1">
					<QuickAction label="Transação" onClick={onNewTransaction}>
						<LuPlus aria-hidden="true" size={19} strokeWidth={2.2} />
					</QuickAction>
					<QuickAction label="Compra" onClick={onNewPurchase}>
						<LuCreditCard aria-hidden="true" size={19} />
					</QuickAction>
					<QuickAction label="Faturas" to="/credit-cards">
						<LuFileText aria-hidden="true" size={19} />
					</QuickAction>
					<QuickAction label="Recorrências" to="/recurring">
						<LuRepeat2 aria-hidden="true" size={19} />
					</QuickAction>
				</div>
			)}
		</article>
	);
}

function QuickAction({
	children,
	label,
	onClick,
	to,
}: {
	children: ReactNode;
	label: string;
	onClick?: () => void;
	to?: "/credit-cards" | "/recurring";
}) {
	const className =
		"flex cursor-pointer flex-col items-center gap-[7px] border-0 bg-transparent p-0 text-white";
	const content = (
		<>
			<span
				className="flex size-12 items-center justify-center rounded-2xl border backdrop-blur-[12px]"
				style={{ background: "rgba(255,255,255,.12)", borderColor: "rgba(255,255,255,.18)" }}
			>
				{children}
			</span>
			<span className="text-[11px] font-semibold" style={{ color: "rgba(255,255,255,.88)" }}>
				{label}
			</span>
		</>
	);
	return to ? (
		<Link className={className} to={to}>
			{content}
		</Link>
	) : (
		<button className={className} onClick={onClick} type="button">
			{content}
		</button>
	);
}
