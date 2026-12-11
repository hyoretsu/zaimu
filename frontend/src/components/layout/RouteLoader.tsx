import { useRouterState } from "@tanstack/react-router";
import { OrbitLoader } from "@/components/ui/ZaimuLoader";
import { routeLoadingLabel } from "./route-loading-label";

/** 1b "Órbita" while a route's code or data loads; `pathname` overrides the router's pending location. */
export function RouteLoader({ pathname }: { pathname?: string }) {
	const pending = useRouterState({ select: state => state.location.pathname });
	return <OrbitLoader className="min-h-[70dvh] w-full" label={routeLoadingLabel(pathname ?? pending)} />;
}
