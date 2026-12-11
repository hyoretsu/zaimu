import { useEffect, useState } from "react";
import { LuChevronDown, LuEye } from "react-icons/lu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { useDataShares, useIncomingShares } from "@/hooks/use-data-shares";
import { cn } from "@/lib/utils";
import { setActiveViewScope, useOverviewViewScope } from "@/lib/view-scope";
import { dashboardColors } from "@/routes/components/dashboard-motion";
import type { ViewScope } from "@/stores/view-scope";

/** View picker (own data, plus everything shared, or plus one owner) for every screen that aggregates accounts. */
export function ViewScopeSelect({ mobile = false }: { mobile?: boolean }) {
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

	if (shares.isSuccess && !incoming.length) return null;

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
						"flex h-11 cursor-pointer items-center gap-2 rounded-2xl border px-3.5 text-[13px] leading-[normal] backdrop-blur-lg transition-[border-color,background] duration-250",
						open
							? "border-[oklch(0.7_0.18_285/.5)] bg-[oklch(0.6_0.2_285/.12)]"
							: "border-white/10 bg-white/4 hover:border-white/25",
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
						style={{
							color: dashboardColors.dim,
							transform: open ? "rotate(180deg)" : "none",
							transition: "transform .35s cubic-bezier(.34,1.56,.64,1)",
						}}
					/>
				</button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className="zc-panel w-64 max-w-[calc(100vw-2rem)] gap-1 rounded-3xl border border-white/10 p-2 ring-0"
				onOpenAutoFocus={event => event.preventDefault()}
				sideOffset={10}
				style={{
					background: "rgba(16,16,22,.86)",
					boxShadow: "inset 0 1px 0 rgba(255,255,255,.08), 0 30px 60px -20px rgba(0,0,0,.85)",
					fontFamily: '"Figtree",ui-sans-serif,system-ui,sans-serif',
				}}
			>
				{options.map(option => {
					const on = option.value === scope;
					return (
						<button
							className="zc-preset cursor-pointer whitespace-nowrap"
							data-on={on || undefined}
							key={option.value}
							onClick={() => {
								setActiveViewScope(option.value as ViewScope);
								setOpen(false);
							}}
							style={{
								background: on ? "oklch(0.6 0.2 285 / .18)" : "transparent",
								border: `1px solid ${on ? "oklch(0.7 0.18 285 / .45)" : "transparent"}`,
								borderRadius: 16,
								color: on ? "#fff" : "#a3a3b4",
								font: "inherit",
								fontSize: 13,
								fontWeight: on ? 700 : 500,
								height: 36,
								padding: "0 12px",
								textAlign: "left",
								transition: "background .2s, color .2s, border-color .2s",
							}}
							type="button"
						>
							{option.label}
						</button>
					);
				})}
			</PopoverContent>
		</Popover>
	);
}
