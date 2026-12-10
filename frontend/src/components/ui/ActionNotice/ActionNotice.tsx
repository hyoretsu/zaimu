import type { CSSProperties } from "react";
import { ActionGroup } from "@/components/ui/ActionGroup";
import type { ActionNoticeProps, ActionNoticeTone } from "./types";

/** Zaimu color of each tone: solid on the icon, hatched and fading on the right side of the card. */
const toneColors: Record<ActionNoticeTone, string> = {
	primary: "oklch(0.76 0.15 285)",
	warning: "#fbbf24",
};

/** Dark glass card for something waiting on the user: colored icon, title, summary, actions and a tone hatch. */
export function ActionNotice({
	action,
	children,
	description,
	icon,
	title,
	tone = "primary",
}: ActionNoticeProps) {
	const color = toneColors[tone];
	return (
		<section
			className="relative isolate overflow-hidden rounded-[20px] border border-white/9 px-4 py-3.5 text-[#f4f4f8] backdrop-blur-xl sm:px-5"
			style={
				{
					"--hatch": color,
					background: "rgba(22,22,30,.72)",
					boxShadow: "inset 0 1px 0 rgba(255,255,255,.06),0 18px 40px -28px rgba(0,0,0,.9)",
				} as CSSProperties
			}
		>
			<span
				aria-hidden="true"
				className="hatch-fade pointer-events-none absolute inset-y-0 right-0 -z-10 w-[70%]"
			/>
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
				<div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
					<span className="mt-px flex shrink-0 [&_svg]:size-[22px] [&_svg]:text-[var(--hatch)]">
						{icon}
					</span>
					<div className="min-w-0">
						<p className="text-[15px] leading-snug font-bold tracking-[-0.01em]">{title}</p>
						<p className="mt-0.5 text-[13px] leading-snug text-[#a1a1b5]">{description}</p>
					</div>
				</div>
				{action ? (
					<ActionGroup className="ml-auto [&_[data-slot=button]]:h-9 [&_[data-slot=button]]:cursor-pointer [&_[data-slot=button]]:rounded-xl [&_[data-slot=button]]:border-transparent [&_[data-slot=button]]:bg-transparent [&_[data-slot=button]]:px-3 [&_[data-slot=button]]:font-semibold [&_[data-slot=button]]:text-[#f4f4f8] [&_[data-slot=button]]:hover:bg-white/10">
						{action}
					</ActionGroup>
				) : null}
			</div>
			{children && <div className="mt-3 space-y-2">{children}</div>}
		</section>
	);
}
