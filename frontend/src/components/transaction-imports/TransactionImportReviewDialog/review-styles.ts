/** Rounded 24px chip of the import review (counters, time, recurrence, alerts). Pair it with a tone. */
export const reviewChip =
	"inline-flex h-6 items-center gap-[5px] rounded-full border px-[9px] text-[11.5px] font-semibold whitespace-nowrap [&_svg]:shrink-0";

export const reviewChipTone = {
	accent: "border-[oklch(0.7_0.18_285/.35)] bg-[oklch(0.55_0.2_285/.14)] text-[oklch(0.85_0.1_285)]",
	muted: "border-white/8 bg-white/[.035] text-[#c4c4d2]",
	neutral: "border-white/10 bg-white/5 text-[#e4e4ee]",
	positive: "border-[rgba(52,211,153,.4)] bg-[rgba(52,211,153,.1)] text-[#6ee7b7]",
	warning: "border-[rgba(251,191,36,.4)] bg-[rgba(251,191,36,.1)] text-[#fcd34d]",
} as const;

/** Square 34px outlined icon button (collapse, edit, recurrence). */
export const reviewIconButton =
	"flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-[11px] border border-white/10 bg-white/4 p-0 text-[#f4f4f8] transition-colors hover:border-white/20 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-white/10 disabled:hover:bg-white/4";

/** Outlined 34px button with icon and text (approve day, ignore alert). */
export const reviewOutlineButton =
	"flex h-[34px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[11px] border border-white/10 bg-white/4 px-3 text-[13px] font-semibold whitespace-nowrap text-[#f4f4f8] transition-colors hover:border-white/20 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-white/10 disabled:hover:bg-white/4";

/** Uppercase caption above a filter group. */
export const reviewCaption =
	"m-0 text-[11px] leading-none font-bold tracking-[.08em] text-[#8b8b9e] uppercase";
