import type { CSSProperties, ReactNode } from "react";
import type { IconType } from "react-icons";
import { Card } from "@/components/ui/Card";
import { AuroraTile } from "@/components/ui/GlassDialog";
import { dashboardEntrance } from "./dashboard-motion";

interface DashboardListCardProps {
	action?: ReactNode;
	children: ReactNode;
	description?: string;
	icon: IconType;
	title: string;
}

/** Hide/blur treatment of monetary values, driven by the `--zb`/`--zo` vars set on `<html>`. */
export const dashboardMoneyStyle: CSSProperties = {
	filter: "var(--zb)",
	opacity: "var(--zo)",
	transition: "filter .55s cubic-bezier(.22,.8,.3,1),opacity .55s ease",
};

/** Row of a dashboard list: glass pill with hover lift of the border. */
export const dashboardListRowClass =
	"flex items-center gap-3 rounded-2xl border border-[rgba(255,255,255,.06)] bg-[rgba(255,255,255,.03)] px-3 py-2.5 transition-[background,border-color] duration-200 hover:border-[rgba(255,255,255,.12)] hover:bg-[rgba(255,255,255,.06)]";

const shimmer: CSSProperties = {
	animation: "zShim 1.5s ease-in-out infinite",
	background:
		"linear-gradient(90deg,rgba(255,255,255,.05) 25%,rgba(255,255,255,.13) 50%,rgba(255,255,255,.05) 75%)",
	backgroundSize: "200% 100%",
	display: "inline-block",
	verticalAlign: "middle",
};

/** Shimmering placeholder block (`zShim`) used by the list skeletons. */
export function DashboardListSkeleton({
	height = "0.8em",
	radius = 8,
	style,
	width,
}: {
	height?: number | string;
	radius?: number | string;
	style?: CSSProperties;
	width?: number | string;
}) {
	return <span aria-hidden="true" style={{ ...shimmer, borderRadius: radius, height, width, ...style }} />;
}

/** Shared frame of the dashboard lists: icon chip, title, subtitle and one header action. */
export function DashboardListCard({
	action,
	children,
	description,
	icon: Icon,
	title,
}: DashboardListCardProps) {
	return (
		<Card
			className="relative min-w-0 gap-3.5 p-[18px] lg:gap-[18px] lg:p-6"
			style={{ animation: dashboardEntrance(0.45, 0.7) }}
			variant="glass"
		>
			<div className="flex items-center gap-3">
				<AuroraTile size={38}>
					<Icon aria-hidden="true" size={18} strokeWidth={2} />
				</AuroraTile>
				<div className="min-w-0 flex-1">
					<h3 className="m-0 text-base font-bold text-[#f4f4f8]">{title}</h3>
					{description && <p className="mt-0.5 mb-0 text-xs text-[#8b8b9e]">{description}</p>}
				</div>
				{action}
			</div>
			{children}
		</Card>
	);
}
