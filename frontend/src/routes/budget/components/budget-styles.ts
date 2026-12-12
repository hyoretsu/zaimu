export {
	accountsChip as budgetChip,
	accountsGlassCard as budgetGlassCard,
	accountsIconButton as budgetIconButton,
	accountsMenuPanel as budgetMenuPanel,
	accountsPrimaryButton as budgetPrimaryButton,
	accountsSecondaryButton as budgetSecondaryButton,
	accountsTileAurora as budgetTileAurora,
} from "@/routes/accounts/components/accounts-styles";

/** Explanatory text under a field or a group of tiles. */
export const budgetHint = "m-0 text-[12.5px] leading-[1.45] text-pretty text-[#8b8b9e]";

/** Amber pill marking a plan with a value of its own in the chosen month. */
export const budgetAdjustedChip =
	"inline-flex h-[22px] items-center rounded-full border border-[rgba(251,191,36,.35)] bg-[rgba(251,191,36,.1)] px-[9px] text-[11.5px] font-semibold whitespace-nowrap text-[#fcd34d]";

/** Red box of a section that could not be calculated or a form that cannot be saved. */
export const budgetErrorBox =
	"m-0 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[18px] border border-[rgba(251,113,133,.3)] bg-[rgba(251,113,133,.07)] px-4 py-3.5 text-[13.5px] text-[#fecdd3] [&_svg]:size-4 [&_svg]:shrink-0";
