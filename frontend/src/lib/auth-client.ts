import { emailOTPClient, multiSessionClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { runtimeConfig } from "./runtime-config";

export const apiUrl = runtimeConfig.apiUrl;
export const publicWebUrl = (import.meta.env.VITE_PUBLIC_WEB_URL || window.location.origin).replace(
	/\/$/,
	"",
);

export const authClient = createAuthClient({
	// Better Auth drops its default /api/auth path when the base URL has a path of its own (the dev proxy's /api).
	baseURL: `${apiUrl}/api/auth`,
	fetchOptions: { credentials: "include" },
	plugins: [emailOTPClient(), multiSessionClient()],
});

export { getAuthErrorMessage } from "./auth-errors";
