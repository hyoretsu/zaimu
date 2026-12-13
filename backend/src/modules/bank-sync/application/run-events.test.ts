import { describe, expect, test } from "bun:test";
import type { RealtimeMessage } from "~/shared/infra/realtime";
import { publishConnectionChange, RunEvents } from "./run-events";
import type { RunView } from "./run-status";

const run = {
	errors: [],
	finishedAt: null,
	id: "run",
	imported: 0,
	linked: 0,
	pending: 0,
	processed: 0,
	startedAt: "2026-12-01T00:00:00.000Z",
	status: "RUNNING",
} satisfies RunView;
const status = { reviews: [], run: { ...run, status: "COMPLETED" } };
const reader = { readRun: async () => run, syncStatus: async () => status };
const create = (scoped: boolean, bus: ConstructorParameters<typeof RunEvents>[3], now = Date.now) =>
	new RunEvents("owner", "run", scoped, bus, now, reader);

const recordingBus = () => {
	const sent: Array<{ userIds: string[]; message: RealtimeMessage }> = [];
	return {
		bus: {
			publish: async (userIds: string[], message: RealtimeMessage) => {
				sent.push({ message, userIds });
			},
		},
		sent,
	};
};

describe("bank sync run events", () => {
	test("progress is throttled, except when forced", async () => {
		const { bus, sent } = recordingBus();
		let now = 10_000;
		const events = create(false, bus, () => now);
		await events.progress(true);
		await events.progress();
		now += 999;
		await events.progress();
		now += 1;
		await events.progress();
		expect(sent).toHaveLength(2);
		expect(sent[0]).toEqual({
			message: {
				aggregateId: "run",
				aggregateType: "bankSyncRun",
				eventType: "progress",
				payload: { run },
			},
			userIds: ["owner"],
		});
	});

	test("scoped runs never report progress to the owner's status", async () => {
		const { bus, sent } = recordingBus();
		await create(true, bus).progress(true);
		expect(sent).toHaveLength(0);
	});

	test("the owner gets the status and what changed; other affected users only what changed", async () => {
		const { bus, sent } = recordingBus();
		const events = create(false, bus);
		events.touch("reviews");
		events.touch("ledger", ["owner", "partner", "viewer"]);
		events.touch("ledger", ["partner"]);
		await events.finished();
		expect(sent).toEqual([
			{
				message: {
					aggregateId: "run",
					aggregateType: "bankSyncRun",
					eventType: "finished",
					payload: { scoped: false, status, touched: ["ledger", "reviews"] },
				},
				userIds: ["owner"],
			},
			{
				message: {
					aggregateId: "run",
					aggregateType: "bankSyncRun",
					eventType: "finished",
					payload: { scoped: false, touched: ["ledger", "reviews"] },
				},
				userIds: ["partner", "viewer"],
			},
		]);
	});

	test("a run that changed nothing tells only its owner", async () => {
		const { bus, sent } = recordingBus();
		await create(true, bus).finished();
		expect(sent.map(entry => entry.userIds)).toEqual([["owner"]]);
		expect(sent[0].message.payload).toEqual({ scoped: true, status, touched: [] });
	});

	test("publish failures never fail the run", async () => {
		const events = create(false, {
			publish: async () => {
				throw new Error("redis down");
			},
		});
		await expect(events.progress(true)).resolves.toBeUndefined();
		await expect(events.finished()).resolves.toBeUndefined();
		await expect(
			publishConnectionChange("owner", "connection", "AUTHORISED", {
				publish: async () => {
					throw new Error("redis down");
				},
			}),
		).resolves.toBeUndefined();
	});
});
