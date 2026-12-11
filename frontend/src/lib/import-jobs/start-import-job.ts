import type { QueryClient } from "@tanstack/react-query";
import { createElement } from "react";
import { FillingCat } from "@/components/ui/ZaimuLoader";
import {
	type CacheMutationMeta,
	captureCacheMutation,
	invalidateMutationCache,
	markMutationCacheStale,
} from "../mutation-cache";
import { getCurrentCacheIdentity } from "../query-cache";
import { toast } from "../toast";
import {
	type ImportJob,
	type ImportJobFileResult,
	type ImportJobKind,
	useImportJobsStore,
} from "./import-job-store";
import { forgetBatch, persistBatch } from "./persisted-batches";

export interface ImportJobContext {
	/** Server-side batches call this once the API accepted the files, so the job can be resumed after a restart. */
	accepted: (batchId: string, fileNames: string[]) => void;
	onProgress: (progress: { completed: number; total: number }) => void;
}

export interface StartImportJobOptions {
	/** Refetched when the job ends, or only marked stale when `run` already put its results in the cache. */
	cacheOperations: CacheMutationMeta["cacheOperations"];
	/** `run` updates the cache itself as each file lands, so the job's end refetches nothing. */
	appliesResults?: boolean;
	/** Same key = same work: a second start while the first is queued or running is refused. */
	dedupeKey: string;
	fileCount: number;
	kind: ImportJobKind;
	label: string;
	/** Device-side parsing cannot continue once the app is closed. */
	needsDevice: boolean;
	onReview?: (importId: string) => void;
	/** Set when resuming a batch the API already accepted. */
	persistedBatchId?: string;
	queryClient: QueryClient;
	/** Card or account the files go to: only jobs of the same scope must wait for each other. */
	scopeId?: string;
	run: (context: ImportJobContext) => Promise<{ results: ImportJobFileResult[] }>;
}

const trackedBatches = new Set<string>();
/** True while this page already follows the batch, so a resume must not start a second job for it. */
export const isBatchTracked = (batchId: string) => trackedBatches.has(batchId);

// Imports reconcile against the previous one of the same card/account, so only those never overlap.
const tails = new Map<string, Promise<unknown>>();

/** Import progress toasts show the cat filling up (the "Enchendo" loader) instead of the generic spinner. */
const importIcon = () => createElement(FillingCat, { width: 20 });

/** Lets the browser paint the closed dialog and the progress toast before heavy work (PDF parsing) blocks the main thread. */
const yieldToPaint = () =>
	new Promise<void>(resolve => {
		const timer = setTimeout(resolve, 100);
		requestAnimationFrame(() => setTimeout(() => (clearTimeout(timer), resolve()), 0));
	});

export function startImportJob(options: StartImportJobOptions): { started: boolean } {
	const { jobs, patch, showErrors, upsert } = useImportJobsStore.getState();
	if (jobs.some(job => job.dedupeKey === options.dedupeKey && job.status !== "completed")) {
		toast.info("Esses arquivos já estão sendo importados.");
		return { started: false };
	}
	const id = crypto.randomUUID();
	const cache = captureCacheMutation();
	const job: ImportJob = {
		completed: 0,
		dedupeKey: options.dedupeKey,
		failures: [],
		id,
		kind: options.kind,
		label: options.label,
		needsPage: !options.persistedBatchId,
		status: "queued",
		total: options.fileCount,
	};
	upsert(job);
	const progressMessage = (completed: number, total: number) =>
		`${options.label}: ${completed} de ${total}`;
	const tailKey = `${options.kind}:${options.scopeId ?? ""}`;
	const previous = tails.get(tailKey);
	toast.loading(previous ? `${options.label}: na fila` : progressMessage(0, options.fileCount), {
		icon: importIcon(),
		id,
	});

	const execute = async () => {
		await yieldToPaint();
		patch(id, { status: "running" });
		let batchId = options.persistedBatchId;
		if (batchId) trackedBatches.add(batchId);
		try {
			const outcome = await options.run({
				accepted: (accepted, fileNames) => {
					batchId = accepted;
					trackedBatches.add(accepted);
					const identity = getCurrentCacheIdentity();
					if (identity)
						persistBatch({ batchId: accepted, fileNames, identity, label: options.label });
					patch(id, { needsPage: options.needsDevice });
				},
				onProgress: ({ completed, total }) => {
					patch(id, { completed, total });
					toast.loading(progressMessage(completed, total), { icon: importIcon(), id });
				},
			});
			const failures = outcome.results
				.filter(item => !item.success)
				.map(item => ({
					aiRetry: item.aiRetry,
					error: item.error ?? "Erro desconhecido",
					fileName: item.fileName,
				}));
			patch(id, { failures, needsPage: false, status: "completed" });
			if (batchId) forgetBatch(batchId);
			toast.dismiss(id);
			void (options.appliesResults ? markMutationCacheStale : invalidateMutationCache)(
				options.queryClient,
				cache,
				{ cacheOperations: options.cacheOperations },
			);
			const imported = outcome.results.filter(item => item.importId);
			const doneId = `${id}:done`;
			if (failures.length) {
				toast.error(
					`${options.label}: ${outcome.results.length - failures.length} importado(s), ${failures.length} com erro.`,
					{
						action: { label: "Ver erros", onClick: () => showErrors(id) },
						duration: Number.POSITIVE_INFINITY,
						id: doneId,
					},
				);
				return;
			}
			const single = outcome.results.length === 1 ? imported[0]?.importId : null;
			toast.success(
				imported.length
					? "Importação concluída. Revise cada arquivo antes de aprovar."
					: "Arquivos sincronizados por completo.",
				{
					action:
						single && options.onReview
							? { label: "Revisar", onClick: () => options.onReview?.(single) }
							: undefined,
					duration: single && options.onReview ? 15_000 : undefined,
					id: doneId,
				},
			);
		} catch (error) {
			const message = error instanceof Error ? error.message : "Não foi possível importar os arquivos.";
			patch(id, {
				failures: [{ error: message, fileName: options.label }],
				needsPage: false,
				status: "completed",
			});
			toast.dismiss(id);
			toast.error(`${options.label}: ${message}`, {
				action: { label: "Ver erros", onClick: () => showErrors(id) },
				duration: Number.POSITIVE_INFINITY,
				id: `${id}:done`,
			});
			// An accepted batch survives a transient failure so the next start can resume it; a failed resume is dropped.
			if (options.persistedBatchId) forgetBatch(options.persistedBatchId);
		}
	};
	tails.set(tailKey, (previous ?? Promise.resolve()).then(execute, execute));
	return { started: true };
}
