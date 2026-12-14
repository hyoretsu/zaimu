import { LuPlus } from "react-icons/lu";
import { Button } from "@/components/ui/Button";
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
				<Button className="relative overflow-hidden" onClick={onNewTransaction} size="2xl">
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
				</Button>
			</div>
		</header>
	);
}
