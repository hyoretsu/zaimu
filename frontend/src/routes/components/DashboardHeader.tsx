import { LuPlus } from "react-icons/lu";
import { dashboardColors, dashboardEntrance } from "./dashboard-motion";
import { DashboardPrivacyToggle } from "./DashboardPrivacyToggle";

interface DashboardHeaderProps {
	firstName: string;
	onNewTransaction: () => void;
}

/** Desktop greeting with the privacy toggle and quick actions. */
export function DashboardHeader({ firstName, onNewTransaction }: DashboardHeaderProps) {
	return (
		<header
			className="flex flex-wrap items-end justify-between gap-6 leading-[normal]"
			style={{ animation: dashboardEntrance() }}
		>
			<div className="flex flex-col gap-1.5">
				<p
					className="m-0 text-[12px] font-bold tracking-[.14em] uppercase"
					style={{ color: dashboardColors.accent }}
				>
					Olá, {firstName}
				</p>
				<h1
					className="m-0 text-[38px] leading-[1.05] font-bold tracking-[-0.035em]"
					style={{ color: dashboardColors.text }}
				>
					Visão geral
				</h1>
				<p className="m-0 text-[15px]" style={{ color: dashboardColors.muted }}>
					Seu dinheiro, compromissos e próximos passos em um só lugar.
				</p>
			</div>
			<div className="flex gap-2.5">
				<DashboardPrivacyToggle variant="header" />
				<button
					className="relative flex h-[46px] cursor-pointer items-center gap-2 overflow-hidden rounded-[14px] border border-white/22 px-5 text-[14px] font-semibold whitespace-nowrap text-white shadow-[inset_0_1px_0_rgba(255,255,255,.25)] transition-transform duration-200 hover:-translate-y-px"
					onClick={onNewTransaction}
					style={{ background: dashboardColors.violet }}
					type="button"
				>
					<span
						aria-hidden="true"
						className="absolute top-0 bottom-0 left-[-60%] w-[40%]"
						style={{
							animation: "zSheen 5s ease-in-out infinite",
							background:
								"linear-gradient(100deg,transparent,rgba(255,255,255,.25),transparent)",
						}}
					/>
					<LuPlus aria-hidden="true" className="relative" size={17} strokeWidth={2.4} />
					<span className="relative">Nova transação</span>
				</button>
			</div>
		</header>
	);
}
