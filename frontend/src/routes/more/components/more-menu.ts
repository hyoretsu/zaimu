import {
	LuCalendarDays,
	LuCircleHelp,
	LuClipboardList,
	LuCloudUpload,
	LuHandCoins,
	LuRepeat2,
	LuSettings2,
	LuShieldCheck,
	LuSlidersHorizontal,
	LuUser,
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
				description: "Sincronização, conta e saída",
				icon: LuSettings2,
				label: "Ajustes",
				to: "/settings",
			},
			{
				description: "Moeda, fuso horário, aparência e notificações",
				icon: LuSlidersHorizontal,
				label: "Preferências",
				to: "/settings/preferences",
			},
			{
				description: "Conecte seus bancos e importe o histórico",
				icon: LuCloudUpload,
				label: "Sincronização bancária",
				to: "/settings/bank-sync",
			},
			{
				description: "Escolha quem vê ou edita seus dados",
				icon: LuUsers,
				label: "Compartilhamento",
				to: "/settings/sharing",
			},
			{
				description: "Gerencie seus dados pessoais",
				icon: LuUser,
				label: "Perfil",
				to: "/settings/account",
			},
			{
				description: "Senha e autenticação",
				icon: LuShieldCheck,
				label: "Segurança",
				to: "/settings/account",
			},
		],
		label: "Conta financeira",
	},
	{
		items: [
			{
				description: "Fale com o suporte por e-mail",
				href: "mailto:developer@hyoretsu.com?subject=Ajuda%20Zaimu",
				icon: LuCircleHelp,
				label: "Ajuda e suporte",
			},
		],
		label: "Suporte",
	},
	{
		items: [
			{
				description: "Gerencie impostos, usuários e dados financeiros",
				icon: LuClipboardList,
				label: "Administração",
				to: "/admin",
			},
		],
		label: "Administração",
	},
] as const;

type MenuItem = (typeof menuGroups)[number]["items"][number];

/** An in-app route (`to`) or an external link such as `mailto:` (`href`). */
export type MoreMenuItem = Pick<MenuItem, "description" | "icon" | "label"> &
	({ href?: undefined; to: Extract<MenuItem, { to: string }>["to"] } | { href: string; to?: undefined });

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
export function getMoreMenu(
	layout: "desktop" | "mobile",
	{ bankSyncAvailable, isAdmin }: { bankSyncAvailable: boolean; isAdmin: boolean },
): MoreMenuGroup[] {
	const navigationPaths = layout === "desktop" ? desktopNavigationPaths : mobileNavigationPaths;
	let firstIndex = 0;
	return menuGroups.flatMap(group => {
		const items = (group.items as readonly MoreMenuItem[]).filter(
			item =>
				!(item.to && navigationPaths.has(item.to)) &&
				(item.to !== "/admin" || isAdmin) &&
				// Only where a provider serves the user's country (today: Open Finance in Brazil).
				(item.to !== "/settings/bank-sync" || bankSyncAvailable),
		);
		if (!items.length) return [];
		const entry = { firstIndex, items, label: group.label };
		firstIndex += items.length;
		return [entry];
	});
}
