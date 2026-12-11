import { primaryNavigation, settingsNavigation } from "./navigation";

const destinations = [...primaryNavigation, settingsNavigation].filter(item => item.to !== "/");

/** Caption of the route-change loader, naming the section being opened ("Carregando transações"). */
export function routeLoadingLabel(pathname: string) {
	if (pathname === "/") return "Carregando visão geral";
	const match = destinations.find(item => pathname === item.to || pathname.startsWith(`${item.to}/`));
	return match ? `Carregando ${match.label.toLocaleLowerCase("pt-BR")}` : "Carregando";
}
