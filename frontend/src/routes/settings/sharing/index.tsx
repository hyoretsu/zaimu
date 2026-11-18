import { createFileRoute } from "@tanstack/react-router";
import { SharingPage } from "@/routes/settings/sharing/components/SharingPage";

export const Route = createFileRoute("/settings/sharing/")({ component: SharingPage });
