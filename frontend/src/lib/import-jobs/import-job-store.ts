import { create } from "zustand";

export type ImportJobKind = "credit-card" | "transaction";

export interface ImportJobFileResult {
	error: string | null;
	fileName: string;
	importId: string | null;
	index: number;
	success: boolean;
}

export interface ImportJobFailure {
	error: string;
	fileName: string;
}

export interface ImportJob {
	completed: number;
	dedupeKey: string;
	failures: ImportJobFailure[];
	id: string;
	kind: ImportJobKind;
	label: string;
	/** True while the work still depends on this page staying alive (device-side parsing or the upload). */
	needsPage: boolean;
	status: "queued" | "running" | "completed";
	total: number;
}

interface ImportJobsState {
	errorsJobId: string | null;
	jobs: ImportJob[];
	patch: (id: string, patch: Partial<ImportJob>) => void;
	showErrors: (id: string | null) => void;
	upsert: (job: ImportJob) => void;
}

export const useImportJobsStore = create<ImportJobsState>(set => ({
	errorsJobId: null,
	jobs: [],
	patch: (id, patch) =>
		set(state => ({ jobs: state.jobs.map(job => (job.id === id ? { ...job, ...patch } : job)) })),
	showErrors: id => set({ errorsJobId: id }),
	upsert: job => set(state => ({ jobs: [...state.jobs.filter(item => item.id !== job.id), job] })),
}));
