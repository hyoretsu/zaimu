import { createFileRoute } from "@tanstack/react-router";
import { RequestVerificationCode, VerifyEmailCode, VerifyEmailLink } from "./components";

export interface VerifySearch {
	sent?: string;
	token?: string;
}

function VerifyEmailPage() {
	const { sent, token } = Route.useSearch();
	if (token) return <VerifyEmailLink token={token} />;
	if (sent) return <VerifyEmailCode email={sent} key={sent} />;
	return <RequestVerificationCode />;
}

export const Route = createFileRoute("/auth/verify-email")({
	component: VerifyEmailPage,
	validateSearch: (search: Record<string, unknown>): VerifySearch => ({
		sent: typeof search.sent === "string" ? search.sent : undefined,
		token: typeof search.token === "string" ? search.token : undefined,
	}),
});
