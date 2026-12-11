import type { ReactNode } from "react";
import { HopLoader } from "@/components/ui/ZaimuLoader";
import { AppLoadingState } from "./AppLoadingState";
import { LocalStorageError } from "./LocalStorageError";
import { SessionUnavailable } from "./SessionUnavailable";

interface AppStartupGateProps {
	children: ReactNode;
	session?: { unavailable: boolean; pending: boolean; retry: () => Promise<void> };
	isAuthenticated: boolean;
	isGuestMode: boolean;
	isInitialized: boolean;
	localDatabase: {
		isError: boolean;
		isFetching: boolean;
		isPending: boolean;
		refetch: () => Promise<unknown>;
	};
}

export function AppStartupGate({
	children,
	isAuthenticated,
	isGuestMode,
	isInitialized,
	localDatabase,
	session,
}: AppStartupGateProps) {
	if (!isInitialized) return <AppLoadingState />;
	if (session?.unavailable && !isGuestMode)
		return <SessionUnavailable onRetry={session.retry} pending={session.pending} />;
	if (isGuestMode && !isAuthenticated) {
		// 1c "Pulinho": first load of the data kept on this device.
		if (localDatabase.isPending || localDatabase.isFetching)
			return <HopLoader className="min-h-dvh w-full bg-[#08080b]" />;
		if (localDatabase.isError)
			return (
				<LocalStorageError
					onRetry={async () => {
						await localDatabase.refetch();
					}}
				/>
			);
	}
	return children;
}
