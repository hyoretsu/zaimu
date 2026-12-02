import { Link, type LinkProps } from "@tanstack/react-router";
import type { IconType } from "react-icons";
import { LuPlus } from "react-icons/lu";

interface DashboardEmptyListProps {
	action?: { label: string; to: LinkProps["to"] };
	description: string;
	icon: IconType;
	title: string;
}

/** Empty state of a dashboard list: dashed frame, icon chip, hint and an optional way forward. */
export function DashboardEmptyList({ action, description, icon: Icon, title }: DashboardEmptyListProps) {
	return (
		<div className="flex flex-col items-center gap-2.5 rounded-[18px] border border-dashed border-[rgba(255,255,255,.12)] bg-[rgba(255,255,255,.02)] px-[18px] py-[26px] text-center">
			<span
				className="flex size-12 items-center justify-center rounded-2xl border"
				style={{
					background: "oklch(0.6 0.2 285 / .14)",
					borderColor: "oklch(0.7 0.18 285 / .3)",
					color: "oklch(0.76 0.17 285)",
				}}
			>
				<Icon aria-hidden="true" size={22} strokeWidth={2} />
			</span>
			<p className="m-0 text-[15px] font-bold text-[#f4f4f8]">{title}</p>
			<p className="m-0 max-w-[300px] text-[13px] leading-normal text-pretty text-[#8b8b9e]">
				{description}
			</p>
			{action && (
				<Link
					className="mt-1 flex h-[38px] cursor-pointer items-center gap-2 rounded-xl border border-[rgba(255,255,255,.12)] bg-[rgba(255,255,255,.06)] px-4 text-[13px] font-semibold text-[#f4f4f8] transition-colors hover:border-[rgba(255,255,255,.3)]"
					to={action.to}
				>
					<LuPlus aria-hidden="true" size={15} strokeWidth={2.4} /> {action.label}
				</Link>
			)}
		</div>
	);
}
