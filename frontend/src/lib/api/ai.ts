import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCacheIdentity } from "@/lib/query-cache";
import { prepareUploadFile } from "@/lib/upload-file";
import client from "./client-api";
import { postAiAssistant, postAiExtractStatement } from "./generated/api";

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

export interface AiAssistantMessage {
	content: string;
	role: "assistant" | "user";
}

export function useAskAiAssistant() {
	return useMutation({
		mutationFn: async (messages: AiAssistantMessage[]) =>
			(await postAiAssistant({ body: { messages } })).data,
	});
}

export function useExtractAiStatement() {
	return useMutation({
		mutationFn: async (data: { file: File; financialAccountId: string }) =>
			(
				await postAiExtractStatement({
					body: {
						file: await prepareUploadFile(data.file),
						financialAccountId: data.financialAccountId,
					},
				})
			).data,
	});
}
