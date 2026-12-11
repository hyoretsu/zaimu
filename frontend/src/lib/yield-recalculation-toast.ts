import { toast } from "./toast";

const message = "Recalculando rendimentos...";
const doneMessage = "Rendimentos recalculados";
const failedMessage = "Não foi possível recalcular os rendimentos";
const doneDurationMs = 2500;

// How long a manual request may wait for the worker to start and finish the recalculation.
const manualRequestTtlMs = 600_000;
const manualRequests = new Map<string, number>();

/** Only recalculations the user asked for here get toasts; automatic ones stay silent. */
export function expectManualYieldRecalculation(accountId: string) {
	const now = Date.now();
	for (const [id, expiresAt] of manualRequests) if (expiresAt <= now) manualRequests.delete(id);
	manualRequests.set(accountId, now + manualRequestTtlMs);
}

const isManualRequest = (accountId: string) => (manualRequests.get(accountId) ?? 0) > Date.now();

/** Tracks accounts whose yields are being recalculated and keeps one loading toast while any remain. */
export function createYieldRecalculationToast() {
	const pending = new Set<string>();
	const failed = new Set<string>();
	let toastId: string | number | undefined;
	const hide = () => {
		const id = toastId;
		toastId = undefined;
		if (id !== undefined) toast.dismiss(id);
	};
	const settle = () => {
		if (pending.size > 0) return;
		hide();
		if (failed.size > 0) toast.error(failedMessage);
		else toast.success(doneMessage, { duration: doneDurationMs });
		failed.clear();
	};
	return {
		dispose() {
			pending.clear();
			failed.clear();
			hide();
		},
		/** The worker retries a failed job, so a failure must not read as a finished recalculation. */
		fail(accountId: string | undefined) {
			if (!accountId || !pending.delete(accountId)) return;
			failed.add(accountId);
			settle();
		},
		finish(accountId: string | undefined) {
			if (!accountId) return;
			manualRequests.delete(accountId);
			if (!pending.delete(accountId)) return;
			failed.delete(accountId);
			settle();
		},
		start(accountId: string | undefined) {
			if (!accountId || !isManualRequest(accountId)) return;
			pending.add(accountId);
			// A dismissed or evicted toast forgets its id, so the next recalculation can show a new one.
			toastId ??= toast.loading(message, {
				dedupeKey: "yield-recalculation",
				onAutoClose: () => {
					toastId = undefined;
				},
				onDismiss: () => {
					toastId = undefined;
				},
			});
		},
	};
}
