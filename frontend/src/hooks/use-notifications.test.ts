import { describe, expect, it } from "bun:test";
import { QueryClient } from "@tanstack/react-query";

if (!globalThis.window)
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
const { notificationsKey, removeNotifications } = await import("./use-notifications");

import type { AppNotification } from "./use-notifications";

describe("notification cache", () => {
	it("removes read notifications without refetching", () => {
		const client = new QueryClient();
		const rows = [{ id: "n1" }, { id: "n2" }] as AppNotification[];
		client.setQueryData(notificationsKey("u"), rows);
		removeNotifications(client, "u", row => row.id === "n1");
		expect(client.getQueryData<AppNotification[]>(notificationsKey("u"))?.map(row => row.id)).toEqual([
			"n2",
		]);
		removeNotifications(client, "u");
		expect(client.getQueryData(notificationsKey("u"))).toEqual([]);
		removeNotifications(client, "missing");
		expect(client.getQueryData(notificationsKey("missing"))).toBeUndefined();
	});
});
