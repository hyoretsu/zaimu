import { tanstackClient } from "@hyoretsu/kubb/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouteLoader } from "@/components/layout/RouteLoader";
import { Toaster } from "@/components/ui/Sonner";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { configureModalRecoveryNavigation } from "@/lib/background-modal-actions";
import { initializeDeepLinks } from "@/lib/deep-links";
import { initializeIconHoverMotion } from "@/lib/icon-hover-motion";
import { configureMutationInvalidation } from "@/lib/mutation-cache";
import { installUpdateBeforeLaunch } from "@/lib/native-updater";
import { shouldRetryQuery } from "@/lib/query-retry";
import { configureQueryTags } from "@/lib/query-tags";
import { telemetry } from "./lib/observability";
import { parseViewSearch, stringifyViewSearch } from "./lib/view-state";
import { initializeVisibleViewport } from "./lib/visible-viewport";
import { routeTree } from "./routeTree.gen";
import "./index.css";

const queryClient = tanstackClient({ staleTime: 1000 * 60 * 5 });
queryClient.setDefaultOptions({
	// Existing identity-scoped policies handle invalidation. Kubb's default
	// mutation callback otherwise invalidates every query without a key.
	mutations: { retry: 0 },
	queries: {
		refetchOnWindowFocus: true,
		retry: shouldRetryQuery,
		staleTime: 1000 * 60 * 5,
	},
});

configureMutationInvalidation(queryClient);
configureQueryTags(queryClient);

const router = createRouter({
	context: {
		queryClient,
	},
	defaultPendingComponent: () => <RouteLoader />,
	defaultPreload: "intent",
	defaultPreloadStaleTime: 0,
	parseSearch: parseViewSearch,
	routeTree,
	stringifySearch: stringifyViewSearch,
});

router.subscribe("onBeforeNavigate", () => telemetry.navigationStart());
router.subscribe("onResolved", () => telemetry.navigation());

configureModalRecoveryNavigation(path => router.navigate({ to: path as never }));

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}

void initializeDeepLinks(router);

const rootElement = document.getElementById("root")!;
await installUpdateBeforeLaunch(rootElement);

createRoot(rootElement).render(
	<StrictMode>
		<QueryClientProvider client={queryClient}>
			<TooltipProvider>
				<RouterProvider router={router} />
				<Toaster position="top-center" richColors />
			</TooltipProvider>
		</QueryClientProvider>
	</StrictMode>,
);

const disposeVisibleViewport = initializeVisibleViewport();
const disposeIconHoverMotion = initializeIconHoverMotion();
if (import.meta.hot)
	import.meta.hot.dispose(() => {
		disposeVisibleViewport();
		disposeIconHoverMotion();
	});
