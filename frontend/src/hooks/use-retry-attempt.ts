import { useState } from "react";

/** Keeps the attempt visible when the request fails at once, e.g. with the server down. */
const MINIMUM_ATTEMPT_MS = 900;

/** Runs a manual retry and reports it as `busy` until it settles, for at least `MINIMUM_ATTEMPT_MS`. */
export function useRetryAttempt(onRetry: () => unknown, pending: boolean) {
	const [retrying, setRetrying] = useState(false);
	const retry = async () => {
		setRetrying(true);
		try {
			await Promise.all([
				onRetry(),
				new Promise(resolve => window.setTimeout(resolve, MINIMUM_ATTEMPT_MS)),
			]);
		} finally {
			setRetrying(false);
		}
	};
	return { busy: pending || retrying, retry };
}
