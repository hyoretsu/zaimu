import type { BankSyncOverview } from "@/lib/api";

export type BankSyncConnectionSummary = BankSyncOverview["connections"][number];

export interface PendingAuthorization {
	authorizeUrl: string | null;
	availableAt: string | null;
	connectionId: string;
}
