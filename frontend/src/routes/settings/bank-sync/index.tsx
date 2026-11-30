import { createFileRoute } from "@tanstack/react-router";
import { BankSyncPage } from "@/routes/settings/bank-sync/components/BankSyncPage";

export const Route = createFileRoute("/settings/bank-sync/")({ component: BankSyncPage });
