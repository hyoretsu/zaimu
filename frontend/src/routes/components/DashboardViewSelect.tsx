import { useEffect, useState } from "react";
import { LuChevronDown, LuEye } from "react-icons/lu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { useDataShares, useIncomingShares } from "@/hooks/use-data-shares";
import { cn } from "@/lib/utils";
import { setActiveViewScope, useOverviewViewScope } from "@/lib/view-scope";
import type { ViewScope } from "@/stores/view-scope";
import { dashboardColors } from "./dashboard-motion";

/** Overview view picker (own data, plus everything shared, or plus one owner) in the dashboard's look. */
export function DashboardViewSelect({ mobile }: { mobile: boolean }) {
	const shares = useDataShares();
	const incoming = useIncomingShares();
	const scope = useOverviewViewScope();
	const [open, setOpen] = useState(false);
	// A revoked share must not keep the user on a view that no longer exists.
	const stale =
		shares.isSuccess &&
		scope !== "own" &&
		scope !== "all" &&
		!incoming.some(share => `user:${share.ownerId}` === scope);
	const noneLeft = shares.isSuccess && incoming.length === 0 && scope !== "own";
	useEffect(() => {
		if (noneLeft) setActiveViewScope("own");
		else if (stale) setActiveViewScope("all");
	}, [noneLeft, stale]);

	const options = [
		{ label: "Minhas finanças", value: "own" },
		...(incoming.length
			? [
					{ label: "Minhas e compartilhadas", value: "all" },
					...incoming.map(share => ({
						label: `Minhas e de ${share.ownerName}`,
						value: `user:${share.ownerId}`,
					})),
				]
			: []),
	];
	const current = options.find(option => option.value === scope)?.label ?? options[0].label;
	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild>
				<button
					aria-label="Visualização"
					className={cn(
						"flex h-11 cursor-pointer items-center gap-2 rounded-2xl border border-white/10 bg-white/4 px-3.5 text-[13px] leading-[normal] backdrop-blur-lg transition-colors hover:border-white/25",
						mobile ? "w-full" : "w-auto",
					)}
					style={{ color: dashboardColors.muted }}
					type="button"
				>
					<LuEye aria-hidden="true" size={15} />
					<span style={{ color: dashboardColors.dim }}>Visualização</span>
					<span className="font-semibold" style={{ color: dashboardColors.text }}>
						{current}
					</span>
					<LuChevronDown
						aria-hidden="true"
						className={cn(mobile && "ml-auto")}
						size={14}
						style={{ color: dashboardColors.dim }}
					/>
				</button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-64 gap-1 p-2">
				{options.map(option => (
					<button
						className={cn(
							"cursor-pointer rounded-xl px-3 py-2 text-left text-[14px] transition-colors hover:bg-white/8",
							option.value === scope && "bg-white/10 font-semibold",
						)}
						key={option.value}
						onClick={() => {
							setActiveViewScope(option.value as ViewScope);
							setOpen(false);
						}}
						type="button"
					>
						{option.label}
					</button>
				))}
			</PopoverContent>
		</Popover>
	);
}
