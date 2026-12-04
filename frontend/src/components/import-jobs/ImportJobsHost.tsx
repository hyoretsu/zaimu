import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { dataService } from "@/lib/dataService";
import { useImportJobsStore } from "@/lib/import-jobs/import-job-store";
import { listPersistedBatches } from "@/lib/import-jobs/persisted-batches";
import { isBatchTracked, startImportJob } from "@/lib/import-jobs/start-import-job";
import { useCacheIdentity } from "@/lib/query-cache";
import { ImportJobErrorsDialog } from "./ImportJobErrorsDialog";

/** Mounted once at the root: keeps import jobs observable, resumable and safe from accidental closing. */
export function ImportJobsHost() {
	const queryClient = useQueryClient();
	const identity = useCacheIdentity();
	const needsPage = useImportJobsStore(state =>
		state.jobs.some(job => job.status !== "completed" && job.needsPage),
	);

	useEffect(() => {
		if (!identity) return;
		for (const batch of listPersistedBatches()) {
			if (batch.identity !== identity || isBatchTracked(batch.batchId)) continue;
			startImportJob({
				cacheOperations: ["transactionImport"],
				dedupeKey: `batch:${batch.batchId}`,
				fileCount: batch.fileNames.length,
				kind: "transaction",
				label: batch.label,
				needsDevice: false,
				persistedBatchId: batch.batchId,
				queryClient,
				run: ({ onProgress }) =>
					dataService.transactionImports.waitForBatch(batch.batchId, onProgress),
			});
		}
	}, [identity, queryClient]);

	useEffect(() => {
		if (!needsPage) return;
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
		window.addEventListener("beforeunload", warn);
		let lock: WakeLockSentinel | undefined;
		let released = false;
		const request = () => {
			if (released || document.visibilityState !== "visible") return;
			navigator.wakeLock?.request("screen").then(
				sentinel => {
					if (released) void sentinel.release();
					else lock = sentinel;
				},
				() => undefined,
			);
		};
		request();
		// The browser drops the lock when the page is hidden; take it again when the user comes back.
		document.addEventListener("visibilitychange", request);
		return () => {
			released = true;
			window.removeEventListener("beforeunload", warn);
			document.removeEventListener("visibilitychange", request);
			void lock?.release();
		};
	}, [needsPage]);

	return <ImportJobErrorsDialog />;
}
