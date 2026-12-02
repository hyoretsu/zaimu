import { Link, type LinkProps } from "@tanstack/react-router";
import { LuCheck, LuChevronRight } from "react-icons/lu";
import { dashboardColors, dashboardGlassCard, useDashboardMobile, useEntered } from "./dashboard-motion";

interface Step {
	description: string;
	done: boolean;
	title: string;
	to: LinkProps["to"];
}

/** Onboarding checklist shown while a new account has nothing to display yet. */
export function DashboardGettingStarted({ steps }: { steps: Step[] }) {
	const mobile = useDashboardMobile();
	const entered = useEntered();
	const done = steps.filter(step => step.done).length;
	return (
		<section style={dashboardGlassCard(mobile, { animationDelay: ".3s" })}>
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div className="flex flex-col gap-1">
					<p
						className="m-0 text-[12px] font-bold tracking-[.12em] uppercase"
						style={{ color: dashboardColors.accent }}
					>
						Primeiros passos
					</p>
					<h2
						className="m-0 text-[20px] font-bold tracking-[-0.02em]"
						style={{ color: dashboardColors.text }}
					>
						Vamos montar seu painel
					</h2>
					<p className="m-0 text-[13px]" style={{ color: dashboardColors.muted }}>
						Três passos e o Zaimu já mostra para onde vai seu dinheiro.
					</p>
				</div>
				<span
					className="rounded-full px-3 py-1.5 text-[12px] font-bold"
					style={{
						background: "oklch(0.6 0.2 285 / .14)",
						border: "1px solid oklch(0.7 0.18 285 / .3)",
						color: dashboardColors.accent,
					}}
				>
					{done} de {steps.length}
				</span>
			</div>
			<div
				aria-valuemax={steps.length}
				aria-valuemin={0}
				aria-valuenow={done}
				className="h-1.5 overflow-hidden rounded-full"
				role="progressbar"
				style={{ background: "rgba(255,255,255,.07)" }}
			>
				<div
					style={{
						background: "linear-gradient(90deg,#a78bfa,#7c3aed)",
						borderRadius: 99,
						height: "100%",
						transition: "width .9s cubic-bezier(.22,.8,.3,1)",
						width: entered ? `${Math.max(4, (done / steps.length) * 100)}%` : 0,
					}}
				/>
			</div>
			<div
				style={{
					display: "grid",
					gap: 10,
					gridTemplateColumns: mobile ? "1fr" : "repeat(3,minmax(0,1fr))",
				}}
			>
				{steps.map((step, index) => (
					<Link
						className="flex cursor-pointer items-center gap-3 rounded-[18px] border border-white/8 bg-white/3 p-3.5 text-left transition-[background-color,border-color] duration-200 hover:border-white/16 hover:bg-white/6"
						key={step.title}
						to={step.to}
					>
						<span
							className="flex size-[34px] shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold"
							style={
								step.done
									? { background: "#22e39a", color: "#04130c" }
									: {
											border: "1.5px dashed oklch(0.7 0.18 285 / .5)",
											color: dashboardColors.accent,
										}
							}
						>
							{step.done ? <LuCheck aria-hidden="true" size={16} /> : index + 1}
						</span>
						<span className="flex min-w-0 flex-1 flex-col gap-0.5">
							<span className="text-[14px] font-bold" style={{ color: dashboardColors.text }}>
								{step.title}
							</span>
							<span className="text-[12px]" style={{ color: dashboardColors.dim }}>
								{step.description}
							</span>
						</span>
						<LuChevronRight
							aria-hidden="true"
							size={16}
							style={{ color: dashboardColors.dim, flexShrink: 0 }}
						/>
					</Link>
				))}
			</div>
		</section>
	);
}
