import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCacheIdentity } from "@/lib/query-cache";
import client from "./client-api";

export interface AiSettings {
	/** False when the server has no provider configured, so the toggle cannot be used. */
	available: boolean;
	consentAt: null | string;
	enabled: boolean;
}

const aiSettingsKey = (identity: string | null) => ["identity", identity, "ai-settings"] as const;

// Manual client: swap for the generated SDK (getAiSettings/patchAiSettings) once it exists.
export const aiApi = {
	settings: async (signal?: AbortSignal) =>
		(await client<AiSettings>({ method: "GET", signal, url: "/ai/settings" })).data,
	updateSettings: async (data: { enabled: boolean }) =>
		(await client<AiSettings>({ data, method: "PATCH", url: "/ai/settings" })).data,
};

export function useAiSettings({ enabled = true }: { enabled?: boolean } = {}) {
	const identity = useCacheIdentity();
	return useQuery({
		enabled,
		queryFn: ({ signal }) => aiApi.settings(signal),
		queryKey: aiSettingsKey(identity),
	});
}

export function useUpdateAiSettings() {
	const identity = useCacheIdentity();
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: aiApi.updateSettings,
		onSuccess: data => queryClient.setQueryData(aiSettingsKey(identity), data),
	});
}
