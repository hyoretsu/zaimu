import { createFileRoute } from "@tanstack/react-router";
import { PreferencesPage } from "@/routes/settings/components/PreferencesPage";

export const Route = createFileRoute("/settings/preferences/")({ component: PreferencesPage });
