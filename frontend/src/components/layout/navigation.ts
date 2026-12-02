import {
	LuArrowLeftRight,
	LuChartPie,
	LuCreditCard,
	LuLandmark,
	LuLayoutGrid,
	LuRepeat2,
	LuSettings2,
	LuWalletCards,
} from "react-icons/lu";

export const primaryNavigation = [
	{ icon: LuChartPie, label: "Visão geral", motion: "pop", to: "/" },
	{ icon: LuArrowLeftRight, label: "Transações", motion: "slide", to: "/transactions" },
	{ icon: LuLandmark, label: "Contas", motion: "bank", to: "/accounts" },
	{ icon: LuCreditCard, label: "Cartões", motion: "flip", to: "/credit-cards" },
	{ icon: LuRepeat2, label: "Recorrências", motion: "spin", to: "/recurring" },
	{ icon: LuLayoutGrid, label: "Mais", motion: "pop", to: "/more" },
] as const;

export const settingsNavigation = { icon: LuSettings2, label: "Ajustes", to: "/settings" } as const;

export const mobileNavigation = [
	{ ...primaryNavigation[0], tabId: "overview" },
	{ ...primaryNavigation[1], tabId: "transactions" },
	{ ...primaryNavigation[2], tabId: "accounts" },
	{ ...primaryNavigation[3], tabId: "creditCards" },
	{ ...primaryNavigation[5], tabId: "more" },
] as const;

export { LuWalletCards };
