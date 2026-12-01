import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { dashboardStagger } from "./dashboard-motion";

interface DashboardListCardProps {
	action?: ReactNode;
	children: ReactNode;
	description?: string;
	icon: IconType;
	index?: number;
	title: string;
}

/** Shared frame of the dashboard lists: icon chip, title, subtitle and one header action. */
export function DashboardListCard({
	action,
	children,
	description,
	icon: Icon,
	index = 0,
	title,
}: DashboardListCardProps) {
	return (
		<section
			className="dash-rise bg-card ring-foreground/10 flex min-w-0 flex-col gap-4 rounded-3xl p-4 ring-1 sm:p-5"
			style={dashboardStagger(index)}
		>
			<header className="flex items-center gap-3">
				<span className="bg-primary/15 text-primary ring-primary/30 flex size-10 shrink-0 items-center justify-center rounded-xl ring-1">
					<Icon aria-hidden="true" className="size-4.5" />
				</span>
				<div className="min-w-0 flex-1">
					<h2 className="truncate text-base font-bold">{title}</h2>
					{description && (
						<p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">{description}</p>
					)}
				</div>
				{action}
			</header>
			{children}
		</section>
	);
}
