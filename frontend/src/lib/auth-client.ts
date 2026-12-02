import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const apiUrl = (import.meta.env.VITE_API_URL || "http://localhost:3333").replace(/\/$/, "");
export const publicWebUrl = (import.meta.env.VITE_PUBLIC_WEB_URL || window.location.origin).replace(
	/\/$/,
	"",
);

export const authClient = createAuthClient({
	baseURL: apiUrl,
	fetchOptions: { credentials: "include" },
	plugins: [emailOTPClient()],
});

export { getAuthErrorMessage } from "./auth-errors";
