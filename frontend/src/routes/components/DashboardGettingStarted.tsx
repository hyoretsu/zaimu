import { Link, type LinkProps } from "@tanstack/react-router";
import { LuArrowRight, LuCheck } from "react-icons/lu";
import { cn } from "@/lib/utils";
import { dashboardStagger } from "./dashboard-motion";

interface Step {
	description: string;
	done: boolean;
	title: string;
	to: LinkProps["to"];
}

/** Onboarding checklist shown while a new account has nothing to display yet. */
export function DashboardGettingStarted({ steps }: { steps: Step[] }) {
	const done = steps.filter(step => step.done).length;
	return (
		<section
			className="dash-rise bg-primary/8 ring-primary/25 flex flex-col gap-4 rounded-3xl p-4 ring-1 sm:p-5"
			style={dashboardStagger(1)}
		>
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<p className="text-primary text-xs font-bold tracking-[0.14em] uppercase">
						Primeiros passos
					</p>
					<h2 className="mt-1 text-xl font-bold tracking-tight">Vamos montar seu painel</h2>
					<p className="text-muted-foreground mt-1 text-sm">
						Três passos e o Zaimu já mostra para onde vai seu dinheiro.
					</p>
				</div>
				<span className="bg-primary/15 text-primary ring-primary/30 rounded-full px-3 py-1 text-xs font-bold ring-1">
					{done} de {steps.length}
				</span>
			</div>
			<div
				aria-valuemax={steps.length}
				aria-valuemin={0}
				aria-valuenow={done}
				className="bg-muted h-1.5 overflow-hidden rounded-full"
				role="progressbar"
			>
				<div
					className="dash-grow h-full rounded-full bg-linear-to-r from-violet-400 to-violet-600"
					style={{ width: `${Math.max(4, (done / steps.length) * 100)}%` }}
				/>
			</div>
			<div className="grid gap-3 md:grid-cols-3">
				{steps.map((step, index) => (
					<Link
						className="group bg-card/60 hover:border-primary/40 hover:bg-card flex items-center gap-3 rounded-2xl border p-3.5 transition-colors"
						key={step.title}
						to={step.to}
					>
						<span
							className={cn(
								"flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold",
								step.done
									? "bg-emerald-500 text-white"
									: "border-primary/60 text-primary border-[1.5px] border-dashed",
							)}
						>
							{step.done ? <LuCheck aria-hidden="true" className="size-4" /> : index + 1}
						</span>
						<span className="flex min-w-0 flex-1 flex-col gap-0.5">
							<span className="text-sm font-bold">{step.title}</span>
							<span className="text-muted-foreground text-xs">{step.description}</span>
						</span>
						<LuArrowRight
							aria-hidden="true"
							className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
						/>
					</Link>
				))}
			</div>
		</section>
	);
}
