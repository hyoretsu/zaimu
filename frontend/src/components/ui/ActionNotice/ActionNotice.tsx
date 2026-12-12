import type { CSSProperties } from "react";
import { ActionGroup } from "@/components/ui/ActionGroup";
import { useActionNoticeLayout } from "./layout-context";
import type { ActionNoticeProps, ActionNoticeTone } from "./types";

/**
 * Zaimu color of each tone: `--tone` is solid on the icon and blurred into the aurora at the right of the card.
 * `brand` pairs the violet with the yellow of the cat.
 */
const toneStyles: Record<ActionNoticeTone, Record<`--${string}`, string>> = {
	brand: { "--tone": "oklch(0.62 0.21 285)", "--tone-below": "rgba(255,216,102,.85)" },
	primary: { "--tone": "oklch(0.76 0.15 285)" },
	warning: { "--tone": "#fbbf24" },
};

/** Glass card for something waiting on the user: colored icon, title, summary, actions and a tone aurora. */
export function ActionNotice({
	action,
	children,
	description,
	icon,
	title,
	tone = "primary",
}: ActionNoticeProps) {
	const toneStyle = toneStyles[tone];
	const layout = useActionNoticeLayout();
	if (layout === "card")
		return (
			<section
				className="relative isolate flex shrink-0 basis-[272px] snap-start flex-col gap-3 overflow-hidden rounded-[20px] border border-white/10 p-3.5 text-[#f4f4f8] backdrop-blur-[40px] backdrop-saturate-150 sm:gap-3.5 sm:p-4"
				style={
					{
						...toneStyle,
						background: "linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.02))",
						boxShadow: "inset 0 1px 0 rgba(255,255,255,.1),0 18px 40px -28px rgba(0,0,0,.9)",
					} as CSSProperties
				}
			>
				<span aria-hidden="true" className="aurora pointer-events-none absolute inset-0 -z-10" />
				<div className="flex min-w-0 items-start gap-[11px] sm:gap-3">
					<span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] border border-white/10 bg-white/6 sm:size-[38px] sm:rounded-xl [&_svg]:size-[18px] [&_svg]:text-[var(--tone)] sm:[&_svg]:size-[19px]">
						{icon}
					</span>
					<div className="min-w-0">
						<p className="text-sm leading-[1.3] font-bold tracking-[-0.01em] sm:text-[15px]">
							{title}
						</p>
						<p className="mt-[3px] text-[12.5px] leading-[1.4] text-pretty text-[#a1a1b5] sm:text-[13px]">
							{description}
						</p>
					</div>
				</div>
				{children && <div className="space-y-2">{children}</div>}
				{action ? (
					<ActionGroup className="mt-auto justify-start [&_[data-slot=button]]:h-9 [&_[data-slot=button]]:cursor-pointer [&_[data-slot=button]]:gap-1.5 [&_[data-slot=button]]:rounded-[11px] [&_[data-slot=button]]:border-white/14 [&_[data-slot=button]]:bg-white/8 [&_[data-slot=button]]:px-3 [&_[data-slot=button]]:text-[13px] [&_[data-slot=button]]:font-semibold [&_[data-slot=button]]:text-[#f4f4f8] [&_[data-slot=button]]:hover:bg-white/14 sm:[&_[data-slot=button]]:h-[34px]">
						{action}
					</ActionGroup>
				) : null}
			</section>
		);
	return (
		<section
			className="relative isolate overflow-hidden rounded-[20px] border border-white/12 px-4 py-3.5 text-[#f4f4f8] backdrop-blur-2xl backdrop-saturate-150 sm:px-5"
			style={
				{
					...toneStyle,
					background: "linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.02))",
					boxShadow: "inset 0 1px 0 rgba(255,255,255,.1),0 18px 40px -28px rgba(0,0,0,.9)",
				} as CSSProperties
			}
		>
			<span aria-hidden="true" className="aurora pointer-events-none absolute inset-0 -z-10" />
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
				<div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
					<span className="mt-px flex shrink-0 [&_svg]:size-[22px] [&_svg]:text-[var(--tone)]">
						{icon}
					</span>
					<div className="min-w-0">
						<p className="text-[15px] leading-snug font-bold tracking-[-0.01em]">{title}</p>
						<p className="mt-0.5 text-[13px] leading-snug text-[#a1a1b5]">{description}</p>
					</div>
				</div>
				{action ? (
					<ActionGroup className="ml-auto [&_[data-slot=button]]:h-9 [&_[data-slot=button]]:cursor-pointer [&_[data-slot=button]]:rounded-xl [&_[data-slot=button]]:border-white/14 [&_[data-slot=button]]:bg-white/8 [&_[data-slot=button]]:px-3 [&_[data-slot=button]]:font-semibold [&_[data-slot=button]]:text-[#f4f4f8] [&_[data-slot=button]]:backdrop-blur-md [&_[data-slot=button]]:hover:bg-white/14">
						{action}
					</ActionGroup>
				) : null}
			</div>
			{children && <div className="mt-3 space-y-2">{children}</div>}
		</section>
	);
}
