import type { IconType } from "react-icons";
import { LuArrowDown, LuArrowLeftRight, LuArrowUp } from "react-icons/lu";
import type { RecurringDirection } from "./types";

/** Icon and accent of each direction: green incomes, violet transfers and red expenses. */
export const directionVisuals: Record<RecurringDirection, { color: string; icon: IconType }> = {
	EXPENSE: { color: "#fb7185", icon: LuArrowUp },
	INCOME: { color: "#34d399", icon: LuArrowDown },
	TRANSFER: { color: "oklch(0.8 0.13 285)", icon: LuArrowLeftRight },
};
