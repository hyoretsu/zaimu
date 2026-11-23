import { expect, test } from "bun:test";
import { IDBFactory } from "fake-indexeddb";
import { requestResult } from "./idb";

test("retained legacy rows do not abort preference writes or reopening newer schemas", async () => {
	Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: new IDBFactory() });
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
	const opening = indexedDB.open("zaimu-local", 16);
	opening.onupgradeneeded = () => {
		opening.result
			.createObjectStore("application-upgrade", { keyPath: "id" })
			.put({ id: "state", status: "complete", version: 13 });
		opening.result
			.createObjectStore("scoped-debts", { keyPath: "scopedId" })
			.put({ data: { amount: 123 }, scopedId: "legacy-debt" });
		opening.result.createObjectStore("scoped-salaries", { keyPath: "scopedId" });
	};
	const previous = await requestResult(opening);
	previous.close();
	const { initLocalDb, localMeta } = await import("./localStorage");
	const database = await initLocalDb();
	expect(database.objectStoreNames.contains("scoped-debts")).toBe(true);
	expect(database.objectStoreNames.contains("scoped-salaries")).toBe(false);
	expect(
		await requestResult(
			database.transaction("scoped-debts").objectStore("scoped-debts").get("legacy-debt"),
		),
	).toEqual({ data: { amount: 123 }, scopedId: "legacy-debt" });
	const owner = "guest:preferences-test";
	await localMeta.set("currency-preference", { preferredCurrency: "EUR" }, owner);
	await localMeta.set("institution-country", "PT", owner);
	expect(await localMeta.get("currency-preference", owner)).toEqual({ preferredCurrency: "EUR" });
	expect(await localMeta.get("institution-country", owner)).toBe("PT");

	// Another build may have already advanced the schema past the cleanup version.
	const newer = indexedDB.open("zaimu-local", database.version + 1);
	const advanced = await requestResult(newer);
	const version = advanced.version;
	advanced.close();
	const reopened = await initLocalDb();
	expect(reopened.version).toBe(version);
	expect(await localMeta.get("currency-preference", owner)).toEqual({ preferredCurrency: "EUR" });
	expect(await localMeta.get("institution-country", owner)).toBe("PT");
	reopened.onversionchange?.call(reopened, {} as IDBVersionChangeEvent);
});

test("upgrading to the network schema drops synced user rows but keeps guest data", async () => {
	Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: new IDBFactory() });
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
	const opening = indexedDB.open("zaimu-local", 18);
	opening.onupgradeneeded = () => {
		opening.result
			.createObjectStore("application-upgrade", { keyPath: "id" })
			.put({ id: "state", status: "complete", version: 13 });
		const accounts = opening.result.createObjectStore("scoped-accounts", { keyPath: "scopedId" });
		accounts.put({ data: { id: "a" }, ownerKey: "user:u1", scopedId: "user:u1\u0000a" });
		accounts.put({ data: { id: "g" }, ownerKey: "guest:g1", scopedId: "guest:g1\u0000g" });
		opening.result
			.createObjectStore("scoped-meta", { keyPath: "scopedId" })
			.put({ data: 1, ownerKey: "user:u1", scopedId: "user:u1\u0000lastSyncAt" });
	};
	(await requestResult(opening)).close();
	const { initLocalDb } = await import("./localStorage");
	const database = await initLocalDb();
	const reading = database.transaction(["scoped-accounts", "scoped-meta"], "readonly");
	const accounts = await requestResult(reading.objectStore("scoped-accounts").getAll());
	expect(accounts.map(row => row.scopedId)).toEqual(["guest:g1\u0000g"]);
	expect(await requestResult(reading.objectStore("scoped-meta").getAll())).toEqual([]);
	database.onversionchange?.call(database, {} as IDBVersionChangeEvent);
});

test("card payments are read through the owner payment-card index after an upgrade", async () => {
	Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: new IDBFactory() });
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
	const row = (owner: string, id: string, paymentCreditCardId: null | string, deleted = false) => ({
		data: { date: "2026-01-01", id, paymentCreditCardId },
		deleted,
		localId: id,
		ownerKey: owner,
		scopedId: `${owner}\u0000${id}`,
	});
	const opening = indexedDB.open("zaimu-local", 19);
	opening.onupgradeneeded = () => {
		opening.result
			.createObjectStore("application-upgrade", { keyPath: "id" })
			.put({ id: "state", status: "complete", version: 13 });
		const transactions = opening.result.createObjectStore("scoped-transactions", { keyPath: "scopedId" });
		transactions.createIndex("ownerKey", "ownerKey");
		for (const stored of [
			row("guest:g1", "pay-1", "card-1"),
			row("guest:g1", "pay-2", "card-2"),
			row("guest:g1", "pay-gone", "card-1", true),
			row("guest:g1", "plain", null),
			row("guest:g2", "other-owner", "card-1"),
		])
			transactions.put(stored);
	};
	(await requestResult(opening)).close();
	const { getPaymentsOfCreditCard, initLocalDb } = await import("./localStorage");
	const database = await initLocalDb();
	expect(
		database
			.transaction("scoped-transactions")
			.objectStore("scoped-transactions")
			.indexNames.contains("ownerPaymentCard"),
	).toBe(true);
	expect((await getPaymentsOfCreditCard("card-1", "guest:g1")).map(item => item.data.id)).toEqual([
		"pay-1",
	]);
	expect(await getPaymentsOfCreditCard("card-3", "guest:g1")).toEqual([]);
	database.onversionchange?.call(database, {} as IDBVersionChangeEvent);
});
