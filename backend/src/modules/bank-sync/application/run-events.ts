import { type UserEventBus, userEventBus } from "~/shared/infra/realtime";
import { readRun, syncStatus } from "./run-status";

/**
 * What a run changed, so open clients refetch only that: `ledger` is bank-account entries and balances, `card`
 * is card purchases, bills and card details, `reviews` is the pending import drafts.
 */
export type SyncTouch = "card" | "ledger" | "reviews";

/** Minimum spacing between two progress pushes of one run; the finish push always goes out. */
const progressIntervalMs = 1_000;

type Bus = Pick<UserEventBus, "publish">;
const statusReader = { readRun, syncStatus };

const warn = (error: unknown) => console.warn("Failed to publish bank sync run", error);

/**
 * Realtime pushes of one run. Every push happens after the write it reports has committed (and its server cache
 * entries were retired), so a client applying it never reads older data back.
 */
export class RunEvents {
	private readonly touched = new Set<SyncTouch>();
	/** Users whose cached data the run changed: the owner, debt counterparts and share recipients. */
	private readonly affected = new Set<string>();
	private lastProgress = 0;

	constructor(
		private readonly userId: string,
		private readonly runId: string,
		/** Runs narrowed to one remote account (webhooks) never show in the owner's status. */
		private readonly scoped: boolean,
		private readonly bus: Bus = userEventBus,
		private readonly now: () => number = Date.now,
		private readonly reader: typeof statusReader = statusReader,
	) {}

	touch(kind: SyncTouch, users: readonly string[] = [this.userId]) {
		this.touched.add(kind);
		for (const user of users) this.affected.add(user);
	}

	/** The run's counters for the owner's status, throttled; `force` skips the throttle (the run just started). */
	async progress(force = false) {
		if (this.scoped) return;
		const now = this.now();
		if (!force && now - this.lastProgress < progressIntervalMs) return;
		this.lastProgress = now;
		try {
			const run = await this.reader.readRun(this.userId, this.runId);
			if (run)
				await this.bus.publish([this.userId], {
					aggregateId: this.runId,
					aggregateType: "bankSyncRun",
					eventType: "progress",
					payload: { run },
				});
		} catch (error) {
			warn(error);
		}
	}

	/**
	 * The owner gets the whole status (as `GET /bank-sync/sync` returns it) and what changed; everyone else whose
	 * data changed gets only what changed. Best effort: clients keep a slow safety poll.
	 */
	async finished() {
		const touched = [...this.touched].sort();
		try {
			const status = await this.reader.syncStatus(this.userId);
			const others = [...this.affected].filter(user => user !== this.userId);
			await Promise.all([
				this.bus.publish([this.userId], {
					aggregateId: this.runId,
					aggregateType: "bankSyncRun",
					eventType: "finished",
					payload: { scoped: this.scoped, status, touched },
				}),
				others.length && touched.length
					? this.bus.publish(others, {
							aggregateId: this.runId,
							aggregateType: "bankSyncRun",
							eventType: "finished",
							payload: { scoped: this.scoped, touched },
						})
					: undefined,
			]);
		} catch (error) {
			warn(error);
		}
	}
}

/** A webhook told us a connection changed (e.g. the user finished authorizing it at the bank). */
export async function publishConnectionChange(
	userId: string,
	connectionId: string,
	status: string,
	bus: Bus = userEventBus,
) {
	await bus
		.publish([userId], {
			aggregateId: connectionId,
			aggregateType: "bankSyncConnection",
			eventType: "updated",
			payload: { status },
		})
		.catch(warn);
}
