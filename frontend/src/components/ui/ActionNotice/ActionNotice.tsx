import { ActionGroup } from "@/components/ui/ActionGroup";
import { cn } from "@/lib/utils";
import type { ActionNoticeProps, ActionNoticeTone } from "./types";

const toneClasses: Record<ActionNoticeTone, { action: string; bar: string; card: string; icon: string }> = {
	primary: {
		action: "[&_[data-slot=button]]:border-primary/35 [&_[data-slot=button]]:bg-primary/12 [&_[data-slot=button]]:text-primary dark:[&_[data-slot=button]]:text-[oklch(0.82_0.1_285)] [&_[data-slot=button]]:hover:bg-primary/20",
		bar: "bg-primary",
		card: "border-primary/30 bg-[linear-gradient(100deg,color-mix(in_oklch,var(--primary)_14%,transparent),color-mix(in_oklch,var(--primary)_4%,transparent)_60%,transparent)]",
		icon: "bg-primary/14 ring-primary/30 text-primary dark:text-[oklch(0.78_0.13_285)]",
	},
	warning: {
		action: "[&_[data-slot=button]]:border-amber-500/40 [&_[data-slot=button]]:bg-amber-500/12 [&_[data-slot=button]]:text-amber-800 dark:[&_[data-slot=button]]:text-amber-200 [&_[data-slot=button]]:hover:bg-amber-500/22",
		bar: "bg-amber-400",
		card: "border-amber-500/30 bg-[linear-gradient(100deg,rgb(245_158_11/.15),rgb(245_158_11/.05)_60%,rgb(245_158_11/.02))]",
		icon: "bg-amber-500/14 ring-amber-500/35 text-amber-600 dark:text-amber-400",
	},
};

/** Highlighted card for something waiting on the user: tinted icon tile, title, summary and actions. */
export function ActionNotice({
	action,
	children,
	description,
	icon,
	title,
	tone = "primary",
}: ActionNoticeProps) {
	const classes = toneClasses[tone];
	return (
		<section
			className={cn(
				"relative overflow-hidden rounded-[20px] border py-3.5 pr-3.5 pl-[18px] sm:pr-4",
				classes.card,
			)}
		>
			<span aria-hidden="true" className={cn("absolute inset-y-0 left-0 w-1", classes.bar)} />
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
				<div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
					<span
						className={cn(
							"flex size-10 shrink-0 items-center justify-center rounded-[13px] ring-1 ring-inset [&_svg]:size-[18px] [&_svg]:text-current",
							classes.icon,
						)}
					>
						{icon}
					</span>
					<div className="min-w-0">
						<p className="text-[15px] leading-snug font-bold tracking-[-0.01em]">{title}</p>
						<p className="text-muted-foreground text-[13px] leading-snug">{description}</p>
					</div>
				</div>
				{action ? (
					<ActionGroup
						className={cn(
							"ml-auto [&_[data-slot=button]]:h-9 [&_[data-slot=button]]:cursor-pointer [&_[data-slot=button]]:rounded-xl [&_[data-slot=button]]:px-3.5 [&_[data-slot=button]]:font-semibold",
							classes.action,
						)}
					>
						{action}
					</ActionGroup>
				) : null}
			</div>
			{children && <div className="mt-3 space-y-2">{children}</div>}
		</section>
	);
}
