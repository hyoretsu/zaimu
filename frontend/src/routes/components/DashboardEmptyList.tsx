import { Link, type LinkProps } from "@tanstack/react-router";
import type { IconType } from "react-icons";
import { LuPlus } from "react-icons/lu";
import { Button } from "@/components/ui/Button";

interface DashboardEmptyListProps {
	action?: { label: string; to: LinkProps["to"] };
	description: string;
	icon: IconType;
	title: string;
}

/** Empty state of a dashboard list: dashed frame, icon chip, hint and an optional way forward. */
export function DashboardEmptyList({ action, description, icon: Icon, title }: DashboardEmptyListProps) {
	return (
		<div className="dash-rise bg-muted/20 flex flex-col items-center gap-2.5 rounded-2xl border border-dashed px-4 py-6 text-center">
			<span className="bg-primary/15 text-primary ring-primary/30 flex size-12 items-center justify-center rounded-2xl ring-1">
				<Icon aria-hidden="true" className="size-5.5" />
			</span>
			<p className="text-[0.95rem] font-bold">{title}</p>
			<p className="text-muted-foreground max-w-xs text-sm leading-relaxed text-pretty">
				{description}
			</p>
			{action && (
				<Button asChild className="mt-1" size="sm" variant="outline">
					<Link to={action.to}>
						<LuPlus /> {action.label}
					</Link>
				</Button>
			)}
		</div>
	);
}
