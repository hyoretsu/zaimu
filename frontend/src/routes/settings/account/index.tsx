import { createFileRoute } from "@tanstack/react-router";
import { AccountPage } from "@/routes/settings/account/components/AccountPage";

export const Route = createFileRoute("/settings/account/")({ component: AccountPage });
