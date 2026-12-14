/** Values the deployment can set per environment in `/config.js` (see frontend/public/config.js). */
interface AppConfig {
	apiUrl?: string;
	cdnUrl?: string;
}

declare global {
	interface Window {
		__APP_CONFIG__?: AppConfig;
	}
}

const injected: AppConfig = (typeof window !== "undefined" && window.__APP_CONFIG__) || {};

const trimmed = (value: string | undefined) => value?.trim().replace(/\/+$/, "") || undefined;

// Runtime value first, then the build-time one (native apps and local development).
const apiUrl = trimmed(injected.apiUrl) ?? trimmed(import.meta.env.VITE_API_URL);
if (!apiUrl && import.meta.env.PROD) {
	throw new Error("apiUrl is not configured: set it in /config.js or build with VITE_API_URL.");
}

export const runtimeConfig = {
	apiUrl: apiUrl ?? "http://localhost:3333",
	cdnUrl: trimmed(injected.cdnUrl) ?? trimmed(import.meta.env.VITE_CDN_URL),
};
