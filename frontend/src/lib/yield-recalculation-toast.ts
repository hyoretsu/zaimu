import { toast } from "./toast";

const message = "Recalculando rendimentos...";
const doneMessage = "Rendimentos recalculados";
const failedMessage = "Não foi possível recalcular os rendimentos";
const doneDurationMs = 2500;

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
			if (!accountId || !pending.delete(accountId)) return;
			failed.delete(accountId);
			settle();
		},
		start(accountId: string | undefined) {
			if (!accountId) return;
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
