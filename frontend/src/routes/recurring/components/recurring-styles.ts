import type { IconType } from "react-icons";
import { LuArrowDown, LuArrowLeftRight, LuArrowUp } from "react-icons/lu";
import type { RecurringDirection } from "./types";

export {
	accountsChip as recurringChip,
	accountsGlassCard as recurringGlassCard,
	accountsIconButton as recurringIconButton,
	accountsPrimaryButton as recurringPrimaryButton,
	accountsSecondaryButton as recurringSecondaryButton,
	accountsSharedChip as recurringSharedChip,
} from "@/routes/accounts/components/accounts-styles";

/** Icon and accent of each direction: green incomes, violet transfers and red expenses. */
export const directionVisuals: Record<RecurringDirection, { color: string; icon: IconType }> = {
	EXPENSE: { color: "#fb7185", icon: LuArrowUp },
	INCOME: { color: "#34d399", icon: LuArrowDown },
	TRANSFER: { color: "oklch(0.8 0.13 285)", icon: LuArrowLeftRight },
};

/** Card around a group of rows. */
export const recurringListCard =
	"overflow-hidden rounded-[22px] border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.018))] shadow-[inset_0_1px_0_rgba(255,255,255,.07)]";

/** Red outlined pill (pending configuration). */
export const recurringDangerChip =
	"inline-flex h-6 items-center gap-[5px] rounded-full border border-[rgba(251,113,133,.4)] bg-[rgba(251,113,133,.12)] px-[9px] text-[11.5px] font-semibold whitespace-nowrap text-[#fecdd3] [&_svg]:size-3";

/** Amber pill (debt split, next date within a week). */
export const recurringAmberChip =
	"inline-flex h-6 min-w-0 items-center gap-[5px] rounded-full border border-[rgba(251,191,36,.35)] bg-[rgba(251,191,36,.1)] px-[9px] text-[11.5px] font-semibold whitespace-nowrap text-[#fcd34d] [&_svg]:size-3 [&_svg]:shrink-0";
