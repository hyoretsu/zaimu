/** Glass surfaces and controls of the accounts screen, following the Zaimu "Contas" design. */

/** Translucent card used by institution cards, account cards, the hidden section and state messages. */
export const accountsGlassCard =
	"border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))] text-[#f4f4f8] shadow-[inset_0_1px_0_rgba(255,255,255,.07)]";

/** Outlined 42px button (secondary header and card actions). */
export const accountsSecondaryButton =
	"flex h-[42px] cursor-pointer items-center justify-center gap-2 rounded-[13px] border border-white/10 bg-white/4 px-3.5 text-sm font-semibold whitespace-nowrap text-[#e4e4ee] transition-colors hover:border-white/20 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:size-[15px] [&_svg]:shrink-0";

/** Filled violet 42px button (create account). */
export const accountsPrimaryButton =
	"flex h-[42px] cursor-pointer items-center justify-center gap-2 rounded-[13px] border border-white/22 bg-[oklch(0.55_0.21_285)] px-[18px] text-sm font-semibold whitespace-nowrap text-white shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_12px_28px_-14px_oklch(0.55_0.21_285)] transition-[filter,transform] hover:brightness-110 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0";

/** Violet-tinted outlined button that opens an institution's accounts. */
export const accountsAccentButton =
	"flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[13px] border border-[oklch(0.7_0.18_285/.4)] bg-[oklch(0.55_0.2_285/.16)] px-3.5 text-[13.5px] font-semibold whitespace-nowrap text-[#f4f4f8] transition-colors hover:bg-[oklch(0.55_0.2_285/.26)] [&_svg]:size-[15px] [&_svg]:shrink-0";

/** Square outlined icon button; pass the size through `size-*`. */
export const accountsIconButton =
	"flex shrink-0 cursor-pointer items-center justify-center rounded-[11px] border border-white/10 bg-white/4 p-0 text-[#f4f4f8] transition-colors hover:border-white/20 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45 aria-expanded:bg-white/12 [&_svg]:size-[15px]";

/** Dark glass dropdown panel (`PopoverContent`). */
export const accountsMenuPanel =
	"zc-panel flex w-[232px] flex-col gap-0.5 rounded-2xl border border-white/10 bg-[rgba(22,22,30,.97)] p-1.5 text-[#e4e4ee] shadow-[0_24px_48px_-16px_rgba(0,0,0,.9)] ring-0";

/** One row of a dropdown panel. */
export const accountsMenuItem =
	"flex h-[38px] w-full cursor-pointer items-center justify-start gap-2.5 rounded-[10px] border-0 bg-transparent px-2.5 text-left text-[13.5px] font-semibold text-[#e4e4ee] shadow-none transition-colors hover:bg-white/7 disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:size-[15px] [&_svg]:shrink-0";

/** Destructive row of a dropdown panel. */
export const accountsMenuDangerItem = `${accountsMenuItem} bg-[rgba(251,113,133,.08)] text-[#fecdd3] hover:bg-[rgba(251,113,133,.22)]`;

/** Small neutral pill (account count, type). */
export const accountsChip =
	"inline-flex h-6 items-center gap-[5px] rounded-full border border-white/10 bg-white/5 px-[9px] text-[11.5px] font-semibold whitespace-nowrap text-[#e4e4ee]";

/** Violet pill marking data shared by someone else. */
export const accountsSharedChip =
	"inline-flex h-6 items-center gap-[5px] rounded-full border border-[oklch(0.7_0.18_285/.35)] bg-[oklch(0.55_0.2_285/.14)] px-[9px] text-[11.5px] font-semibold whitespace-nowrap text-[oklch(0.85_0.1_285)]";

/** Amber and violet aurora behind the headline tiles. */
export const accountsTileAurora = {
	count: "radial-gradient(45% 55% at 80% 20%, oklch(0.55 0.21 285 / .85), transparent 75%),radial-gradient(50% 60% at 20% 85%, color-mix(in oklch, #fbbf24 55%, transparent), transparent 75%)",
	total: "radial-gradient(40% 50% at 80% 20%, color-mix(in oklch, #fbbf24 60%, transparent), transparent 75%),radial-gradient(55% 65% at 20% 85%, oklch(0.55 0.21 285 / .9), transparent 75%)",
} as const;
