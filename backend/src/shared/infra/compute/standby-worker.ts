import { ComputeTimeoutError, type WorkerReply } from "./offload";

export const standbyReadyType = "zaimu.compute.ready";
export const standbyShutdownType = "zaimu.compute.shutdown";
export const standbyStoppedType = "zaimu.compute.stopped";

export interface StandbyOptions {
	/** Delays before consecutive restarts of a slot that keeps dying; the last value repeats. */
	backoffMs?: number[];
	/** Must instantiate the worker with a literal path so the bundler emits its entry. */
	create: () => Worker;
	name: string;
	/** How long a freshly spawned worker may take to import its modules before it is replaced. */
	readyTimeoutMs?: number;
	size: number;
	/** How long `stop` waits for a worker to flush telemetry before terminating it. */
	stopGraceMs?: number;
}

type SlotState = "backoff" | "busy" | "idle" | "starting" | "stopped";

interface Job {
	id: number;
	/** Resolves the job. `undefined` means the worker died and the caller should fall back. */
	settle: (reply: WorkerReply<unknown> | undefined) => void;
}

interface Slot {
	failures: number;
	job?: Job;
	ready: Promise<boolean>;
	resolveReady: (ready: boolean) => void;
	readyTimer?: ReturnType<typeof setTimeout>;
	restartTimer?: ReturnType<typeof setTimeout>;
	state: SlotState;
	stopped?: () => void;
	worker?: Worker;
}

export type StandbyResult<Output> = { used: false } | { used: true; value: Output };

const registry = new Set<StandbyWorkerPool>();

/** Stops every standby pool created in this process; call once on API shutdown. */
export async function stopStandbyWorkers() {
	await Promise.all([...registry].map(pool => pool.stop()));
}

/**
 * Long-lived pre-loaded workers for CPU-bound jobs. One slot runs at most one job at a time; a job that finds
 * no idle slot is reported as not handled so the caller falls back to a disposable worker. A worker that
 * crashes, exits or exceeds a job deadline is terminated and recreated with exponential backoff.
 */
export class StandbyWorkerPool {
	private readonly slots: Slot[] = [];
	private nextJobId = 1;
	private started = false;
	private stopping = false;
	private readonly options: Required<Omit<StandbyOptions, "create" | "name" | "size">> &
		Pick<StandbyOptions, "create" | "name" | "size">;

	constructor(options: StandbyOptions) {
		this.options = {
			backoffMs: [500, 1_000, 2_000, 5_000, 15_000, 30_000],
			readyTimeoutMs: 60_000,
			stopGraceMs: 6_000,
			...options,
		};
		registry.add(this);
	}

	get name() {
		return this.options.name;
	}

	/** Diagnostic view: slot states and the number of consecutive failed starts. */
	inspect() {
		return this.slots.map(slot => ({ failures: slot.failures, state: slot.state }));
	}

	/** Spawns every slot. The returned promise resolves once each slot is idle or has failed its first start. */
	async start() {
		if (this.started || this.stopping) return;
		this.started = true;
		for (let index = 0; index < this.options.size; index++) {
			const slot: Slot = {
				failures: 0,
				ready: Promise.resolve(false),
				resolveReady: () => undefined,
				state: "stopped",
			};
			this.slots.push(slot);
			this.spawn(slot);
		}
		await Promise.all(this.slots.map(slot => slot.ready));
	}

	/**
	 * Runs `input` on an idle (or still starting) standby worker. Resolves `{ used: false }` when no worker is
	 * available or the worker died mid-job; job errors are rethrown and a deadline throws `ComputeTimeoutError`.
	 */
	async run<Input, Output>(
		input: Input,
		{ timeoutMs, traceparent }: { timeoutMs: number; traceparent?: string },
	): Promise<StandbyResult<Output>> {
		const slot = await this.take();
		if (!slot) return { used: false };
		const id = this.nextJobId++;
		const worker = slot.worker!;
		const reply = await new Promise<WorkerReply<unknown> | undefined>(resolve => {
			const timer = setTimeout(() => {
				slot.job = undefined;
				this.recycle(slot, false);
				resolve({
					error: {
						message: new ComputeTimeoutError(timeoutMs).message,
						name: "ComputeTimeoutError",
					},
					ok: false,
				});
			}, timeoutMs);
			slot.job = {
				id,
				settle: result => {
					clearTimeout(timer);
					slot.job = undefined;
					resolve(result);
				},
			};
			try {
				worker.postMessage({
					id,
					input,
					standby: true,
					telemetryContext: { traceparent },
					type: "zaimu.compute",
				});
			} catch {
				slot.job.settle(undefined);
				this.recycle(slot, true);
			}
		});
		if (!reply) return { used: false };
		if (reply.ok) {
			slot.failures = 0;
			return { used: true, value: reply.result as Output };
		}
		if (reply.error.name === "ComputeTimeoutError") throw new ComputeTimeoutError(timeoutMs);
		throw Object.assign(new Error(reply.error.message), { name: reply.error.name });
	}

	/** Asks every worker to flush telemetry and exit, terminating whatever has not stopped within the grace. */
	async stop() {
		if (this.stopping) return;
		this.stopping = true;
		registry.delete(this);
		await Promise.all(
			this.slots.map(async slot => {
				clearTimeout(slot.restartTimer);
				clearTimeout(slot.readyTimer);
				const worker = slot.worker;
				const wasIdle = slot.state === "idle" || slot.state === "busy";
				slot.state = "stopped";
				slot.job?.settle(undefined);
				slot.resolveReady(false);
				if (!worker) return;
				if (wasIdle) {
					await new Promise<void>(resolve => {
						const timer = setTimeout(resolve, this.options.stopGraceMs);
						slot.stopped = () => {
							clearTimeout(timer);
							resolve();
						};
						try {
							worker.postMessage({ type: standbyShutdownType });
						} catch {
							slot.stopped();
						}
					});
				}
				this.detach(slot);
			}),
		);
	}

	private async take(): Promise<Slot | undefined> {
		if (this.stopping) return undefined;
		let slot = this.slots.find(candidate => candidate.state === "idle");
		if (!slot) {
			const starting = this.slots.find(candidate => candidate.state === "starting");
			// Waiting for a start already under way is never slower than spawning a disposable worker.
			if (!starting || !(await starting.ready)) return undefined;
			slot = starting.state === "idle" ? starting : undefined;
		}
		if (slot?.state !== "idle") return undefined;
		slot.state = "busy";
		return slot;
	}

	private spawn(slot: Slot) {
		if (this.stopping) return;
		slot.state = "starting";
		slot.ready = new Promise<boolean>(resolve => {
			slot.resolveReady = resolve;
		});
		let worker: Worker;
		try {
			worker = this.options.create();
		} catch {
			this.recycle(slot, true);
			return;
		}
		slot.worker = worker;
		slot.readyTimer = setTimeout(() => this.recycle(slot, true), this.options.readyTimeoutMs);
		worker.addEventListener("message", (event: MessageEvent) => {
			if (slot.worker !== worker) return;
			const data = event.data as { id?: number; ok?: boolean; type?: string } | null;
			if (data?.type === standbyReadyType && slot.state === "starting") {
				clearTimeout(slot.readyTimer);
				slot.state = "idle";
				slot.resolveReady(true);
			} else if (data?.type === standbyStoppedType) {
				slot.stopped?.();
			} else if (data && typeof data.ok === "boolean" && slot.job && data.id === slot.job.id) {
				const job = slot.job;
				slot.state = "idle";
				job.settle(data as unknown as WorkerReply<unknown>);
			}
		});
		const died = () => {
			if (slot.worker !== worker || slot.state === "stopped") return;
			const job = slot.job;
			job?.settle(undefined);
			this.recycle(slot, true);
		};
		worker.addEventListener("error", died);
		worker.addEventListener("close", died);
	}

	private detach(slot: Slot) {
		const worker = slot.worker;
		slot.worker = undefined;
		clearTimeout(slot.readyTimer);
		try {
			worker?.terminate();
		} catch {
			// Already gone.
		}
	}

	/** Terminates the slot's worker and, unless the pool is stopping, schedules a replacement after backoff. */
	private recycle(slot: Slot, countFailure: boolean) {
		this.detach(slot);
		slot.resolveReady(false);
		if (this.stopping) {
			slot.state = "stopped";
			return;
		}
		slot.state = "backoff";
		const delays = this.options.backoffMs;
		const delay = delays[Math.min(slot.failures, delays.length - 1)] ?? 0;
		if (countFailure) slot.failures++;
		clearTimeout(slot.restartTimer);
		slot.restartTimer = setTimeout(() => this.spawn(slot), delay);
	}
}
