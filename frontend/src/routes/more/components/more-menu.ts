import {
	LuCalendarDays,
	LuClipboardList,
	LuHandCoins,
	LuRepeat2,
	LuSettings2,
	LuUsers,
	LuWrench,
} from "react-icons/lu";
import { mobileNavigation, primaryNavigation, settingsNavigation } from "@/components/layout/navigation";

const menuGroups = [
	{
		items: [
			{
				description: "Planeje despesas por tag e faturas de todos os cartões",
				icon: LuCalendarDays,
				label: "Orçamento mensal",
				to: "/budget",
			},
			{
				description: "Centralize salários, assinaturas e pagamentos",
				icon: LuRepeat2,
				label: "Recorrências",
				to: "/recurring",
			},
		],
		label: "Planejamento",
	},
	{
		items: [
			{
				description: "Acompanhe dívidas pessoais",
				icon: LuUsers,
				label: "Dívidas",
				to: "/debts",
			},
			{
				description: "Gerencie empréstimos e financiamentos",
				icon: LuHandCoins,
				label: "Empréstimos",
				to: "/loans",
			},
		],
		label: "Dívidas e crédito",
	},
	{
		items: [
			{
				description: "Compare empréstimos e simule cenários",
				icon: LuWrench,
				label: "Ferramentas",
				to: "/tools",
			},
		],
		label: "Ferramentas",
	},
	{
		items: [
			{
				description: "Gerencie impostos, usuários e dados financeiros",
				icon: LuClipboardList,
				label: "Administração",
				to: "/admin",
			},
			{
				description: "Preferências do aplicativo",
				icon: LuSettings2,
				label: "Ajustes",
				to: "/settings",
			},
		],
		label: "Conta",
	},
] as const;

export type MoreMenuItem = (typeof menuGroups)[number]["items"][number];

export interface MoreMenuGroup {
	/** Position of the group's first item in the whole menu, which staggers the entrance. */
	firstIndex: number;
	items: MoreMenuItem[];
	label: string;
}

const desktopNavigationPaths = new Set<string>(
	[...primaryNavigation, settingsNavigation].map(item => item.to),
);
const mobileNavigationPaths = new Set<string>(mobileNavigation.map(item => item.to));

/** Groups with the items that the navigation of the given layout does not already show. */
export function getMoreMenu(layout: "desktop" | "mobile", isAdmin: boolean): MoreMenuGroup[] {
	const navigationPaths = layout === "desktop" ? desktopNavigationPaths : mobileNavigationPaths;
	let firstIndex = 0;
	return menuGroups.flatMap(group => {
		const items = (group.items as readonly MoreMenuItem[]).filter(
			item => !navigationPaths.has(item.to) && (item.to !== "/admin" || isAdmin),
		);
		if (!items.length) return [];
		const entry = { firstIndex, items, label: group.label };
		firstIndex += items.length;
		return [entry];
	});
}
