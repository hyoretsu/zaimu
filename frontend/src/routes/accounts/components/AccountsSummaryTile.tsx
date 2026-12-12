import type { ReactNode } from "react";

/** Headline glass tile of the accounts screen: icon label, big value and per-owner lines over an aurora. */
export function AccountsSummaryTile({
	aurora,
	children,
	icon,
	label,
}: {
	aurora: string;
	children: ReactNode;
	icon: ReactNode;
	label: string;
}) {
	return (
		<div className="relative isolate flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-[20px] border border-white/12 bg-[rgba(18,18,24,.9)] p-3.5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,.12)] sm:gap-2.5 sm:rounded-[24px] sm:p-[22px]">
			<span
				aria-hidden="true"
				className="pointer-events-none absolute -inset-[35%] -z-10 blur-[28px]"
				style={{ background: aurora }}
			/>
			<p className="m-0 flex items-center gap-1.5 text-xs font-semibold text-white/80 sm:text-[13.5px] [&_svg]:size-[13px] sm:[&_svg]:size-[15px]">
				{icon}
				{label}
			</p>
			{children}
		</div>
	);
}
