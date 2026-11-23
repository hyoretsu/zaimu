import { createFileRoute } from "@tanstack/react-router";
import { NetworksPage } from "./components";
export const Route = createFileRoute("/admin/networks/")({ component: NetworksPage });
