import { LuWalletCards } from "react-icons/lu";
import { Skeleton } from "@/components/ui/Skeleton";
import { catOutline } from "@/lib/cat-paths";
import { dashboardStagger } from "./dashboard-motion";
import { DashboardPrivacyToggle } from "./DashboardPrivacyToggle";

export interface BalancePart {
	color: string;
	label: string;
	value: number;
}

interface DashboardBalanceHeroProps {
	balance?: string;
	format: (value: number) => string;
	label: string;
	loading?: boolean;
	note?: string;
	parts?: BalancePart[];
}

const shimmer =
	"bg-white/15 bg-[linear-gradient(100deg,transparent_30%,rgb(255_255_255/0.22)_50%,transparent_70%)]";

export function DashboardBalanceHero({
	balance,
	format,
	label,
	loading = false,
	note,
	parts = [],
}: DashboardBalanceHeroProps) {
	const total = parts.reduce((sum, part) => sum + Math.max(0, part.value), 0);
	const share = (value: number) => (total > 0 ? Math.max(0, value) / total : 0);
	return (
		<article
			aria-busy={loading}
			className="dash-rise shadow-primary/25 relative flex flex-col gap-5 overflow-hidden rounded-3xl bg-linear-to-br from-[#6a5cf0] via-[#5146d8] to-[#352a96] p-5 text-white shadow-xl ring-1 ring-white/15 sm:p-6 xl:row-span-2"
			style={dashboardStagger(0)}
		>
			<div
				aria-hidden="true"
				className="pointer-events-none absolute -top-28 -right-20 size-72 animate-[dash-drift_22s_ease-in-out_infinite] rounded-full bg-white/10 blur-3xl"
			/>
			<svg
				aria-hidden="true"
				className="pointer-events-none absolute -right-14 -bottom-12 w-72 -rotate-14 fill-none stroke-white/15"
				strokeWidth={1.5}
				viewBox="0 0 445.41 322.16"
			>
				<path d={catOutline} vectorEffect="non-scaling-stroke" />
			</svg>
			<div className="relative flex items-center justify-between gap-3">
				<span className="flex items-center gap-2 text-sm font-semibold text-white/90">
					<LuWalletCards aria-hidden="true" className="size-4 shrink-0" />
					{label}
				</span>
				<DashboardPrivacyToggle />
			</div>
			<div className="relative flex flex-col gap-2.5">
				{loading ? (
					<>
						<Skeleton aria-hidden="true" className={`h-10 w-56 max-w-full ${shimmer}`} />
						<Skeleton aria-hidden="true" className={`h-7 w-44 rounded-full ${shimmer}`} />
					</>
				) : (
					<>
						<p className="z-money text-4xl font-extrabold tracking-tight tabular-nums sm:text-5xl">
							{balance}
						</p>
						{note && (
							<span className="w-fit rounded-full border border-white/15 bg-white/12 px-2.5 py-1 text-xs font-semibold text-white/90">
								{note}
							</span>
						)}
					</>
				)}
			</div>
			<div className="relative mt-auto flex flex-col gap-3">
				<div className="flex h-2.5 gap-1" role="presentation">
					{loading
						? [0, 1, 2].map(item => (
								<Skeleton
									aria-hidden="true"
									className={`h-full flex-1 rounded-full ${shimmer}`}
									key={item}
								/>
							))
						: parts.map((part, index) => (
								<div
									className="dash-grow h-full min-w-1.5 rounded-full"
									key={part.label}
									style={{
										...dashboardStagger(index),
										background: part.color,
										flexGrow: Math.max(share(part.value), 0.02),
									}}
								/>
							))}
				</div>
				<ul className="flex flex-col">
					{loading
						? [0, 1, 2].map(item => (
								<li
									className="flex items-center gap-3 border-t border-white/10 py-2"
									key={item}
								>
									<Skeleton
										aria-hidden="true"
										className={`size-2.5 rounded-sm ${shimmer}`}
									/>
									<Skeleton aria-hidden="true" className={`h-4 flex-1 ${shimmer}`} />
									<Skeleton aria-hidden="true" className={`h-4 w-20 ${shimmer}`} />
								</li>
							))
						: parts.map(part => (
								<li
									className="flex items-center gap-3 border-t border-white/10 py-2 text-sm"
									key={part.label}
								>
									<span
										aria-hidden="true"
										className="size-2.5 shrink-0 rounded-sm"
										style={{ background: part.color }}
									/>
									<span className="flex-1 text-white/90">{part.label}</span>
									<span className="text-xs text-white/60 tabular-nums">
										{Math.round(share(part.value) * 100)}%
									</span>
									<span className="z-money min-w-24 text-right font-bold tabular-nums">
										{format(part.value)}
									</span>
								</li>
							))}
				</ul>
			</div>
		</article>
	);
}
