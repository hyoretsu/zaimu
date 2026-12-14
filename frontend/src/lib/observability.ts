import { initializeBrowser } from "@zaimu/observability/browser";
import { runtimeConfig } from "./runtime-config";

const api = new URL(runtimeConfig.apiUrl);
export const telemetry = initializeBrowser({
	apiOrigin: api.origin,
	// On by default in production builds; VITE_OTEL_ENABLED=false/true overrides in either mode.
	enabled: (import.meta.env.VITE_OTEL_ENABLED || String(import.meta.env.PROD)) === "true",
	// Appended rather than resolved so a path in the API URL (the dev proxy's /api) is kept.
	endpoint: `${api.href.replace(/\/$/, "")}/telemetry/traces`,
	project: "zaimu",
	tauri: "__TAURI_INTERNALS__" in window,
	version: import.meta.env.MODE,
});
