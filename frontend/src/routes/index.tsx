import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/routes/components/DashboardPage";

export const Route = createFileRoute("/")({
	component: DashboardPage,
	validateSearch: (search: Record<string, unknown>): { transfer?: string } => ({
		transfer: typeof search.transfer === "string" ? search.transfer : undefined,
	}),
});
