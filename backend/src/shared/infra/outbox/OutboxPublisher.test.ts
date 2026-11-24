import { describe, expect, mock, spyOn, test } from "bun:test";
import { createEventEnvelope } from "~/shared/application/events";
import type { EventBrokerPort } from "~/shared/application/ports";
import { OutboxPublisher } from "./OutboxPublisher";
import type { PostgresOutbox } from "./PostgresOutbox";

const event = createEventEnvelope({
	aggregateId: "aggregate",
	aggregateType: "transaction",
	correlationId: "correlation",
	eventId: "event",
	eventType: "updated",
	payload: {},
	userIds: ["user"],
});

describe("OutboxPublisher", () => {
	test("continues polling after a transient claim failure", async () => {
		let attempts = 0;
		let publisher: OutboxPublisher;
		const outbox = {
			claim: mock(async () => {
				attempts++;
				if (attempts === 1) throw new Error("temporary database outage");
				publisher.stop();
				return [];
			}),
		} as unknown as PostgresOutbox;
		publisher = new OutboxPublisher({} as EventBrokerPort, outbox);
		await publisher.run(0);
		expect(outbox.claim).toHaveBeenCalledTimes(2);
	});

	test("backs off while idle and returns to the base interval after work", async () => {
		const claims = [[], [], [], [{ ...event, attempts: 1 }], [], []];
		let publisher: OutboxPublisher;
		const sleep = spyOn(Bun, "sleep").mockImplementation((async () => {}) as typeof Bun.sleep);
		const outbox = {
			claim: mock(async () => {
				const next = claims.shift();
				if (!next) {
					publisher.stop();
					return [];
				}
				return next;
			}),
			markPublishedMany: mock(async () => {}),
			release: mock(async () => {}),
		} as unknown as PostgresOutbox;
		publisher = new OutboxPublisher({ publish: async () => {} } as unknown as EventBrokerPort, outbox);
		await publisher.run(10, 40);
		expect(sleep.mock.calls.map(call => call[0])).toEqual([10, 20, 40, 10, 20, 40]);
		sleep.mockRestore();
	});

	test("releases an event when publisher confirmation fails", async () => {
		const broker = {
			publish: mock(async () => {
				throw new Error("confirm lost");
			}),
		} as unknown as EventBrokerPort;
		const outbox = {
			claim: mock(async () => [{ ...event, attempts: 1 }]),
			markPublishedMany: mock(async () => {}),
			release: mock(async () => {}),
		} as unknown as PostgresOutbox;
		await new OutboxPublisher(broker, outbox).publishBatch();
		expect(outbox.release).toHaveBeenCalledWith(event.eventId, expect.any(Error));
		expect(outbox.markPublishedMany).toHaveBeenCalledWith([]);
	});

	test("routes recovered commands and marks them only after confirmation", async () => {
		const command = { ...event, eventType: "command.reference-rate-fetch" };
		const broker = { publish: mock(async () => {}) } as unknown as EventBrokerPort;
		const outbox = {
			claim: mock(async () => [{ ...command, attempts: 2 }]),
			markPublishedMany: mock(async () => {}),
			release: mock(async () => {}),
		} as unknown as PostgresOutbox;
		await new OutboxPublisher(broker, outbox).publishBatch();
		expect(broker.publish).toHaveBeenCalledWith(
			"zaimu.commands",
			"reference-rate-fetch",
			expect.objectContaining({ eventId: event.eventId }),
		);
		expect(outbox.markPublishedMany).toHaveBeenCalledWith([event.eventId]);
	});
});
