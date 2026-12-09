import { useAiSettings } from "@/lib/api";

/** True only when the server has a provider and the user opted in to AI assistance. */
export function useAiEnabled() {
	const settings = useAiSettings();
	return Boolean(settings.data?.available && settings.data.enabled);
}
