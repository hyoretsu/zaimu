import type { IconType } from "react-icons";
import {
	LuBanknote,
	LuBitcoin,
	LuCreditCard,
	LuLandmark,
	LuPiggyBank,
	LuSparkles,
	LuWallet,
} from "react-icons/lu";
import type { FinancialAccount } from "@/lib/api";

/** Icon of each financial account type, shared by account cards and institution previews. */
export const accountTypeIcons: Record<FinancialAccount["type"], IconType> = {
	CASH: LuBanknote,
	CHECKING: LuLandmark,
	CREDIT_CARD: LuCreditCard,
	CRYPTO: LuBitcoin,
	INVESTMENT: LuWallet,
	REWARDS: LuSparkles,
	SAVINGS: LuPiggyBank,
};
