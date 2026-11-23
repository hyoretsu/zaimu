import { expect, test } from "bun:test";
import { IDBFactory } from "fake-indexeddb";
import { requestResult, transactionDone } from "../idb";
import { upgradeTextTags } from "./migrate-text-tags";

const stores = ["categories", "creditBooks", "monthlyBudgets", "recurrences", "transactions"] as const;

async function fixture() {
	const opening = new IDBFactory().open("text-tags-test", 1);
	opening.onupgradeneeded = () => {
		const database = opening.result;
		database.createObjectStore("application-upgrade", { keyPath: "id" });
		for (const name of stores) database.createObjectStore(`scoped-${name}`, { keyPath: "scopedId" });
	};
	return requestResult(opening);
}

const row = (owner: string, id: string, data: unknown, extra = {}) => ({
	data,
	localId: id,
	modifiedAt: 5,
	ownerKey: owner,
	scopedId: `${owner}\u0000${id}`,
	...extra,
});

test("category references become tag texts, budgets use the tag text and categories are archived", async () => {
	const database = await fixture();
	try {
		const tx = database.transaction(
			stores.map(name => `scoped-${name}`),
			"readwrite",
		);
		const done = transactionDone(tx);
		tx.objectStore("scoped-categories").put(
			row("guest:a", "c1", { color: "red", id: "c1", name: "  Lazer  " }),
		);
		tx.objectStore("scoped-categories").put(row("guest:a", "c2", { id: "c2", name: "Casa   Nova" }));
		tx.objectStore("scoped-categories").put(row("guest:b", "c1", { id: "c1", name: "Outro" }));
		tx.objectStore("scoped-transactions").put(
			row("guest:a", "t", { id: "t", tagIds: ["c1", "c2", "c1", "missing"] }, { deleted: true }),
		);
		tx.objectStore("scoped-transactions").put(row("guest:b", "t", { id: "t", tagIds: ["c1"] }));
		tx.objectStore("scoped-recurrences").put(
			row("guest:a", "r", { id: "r", tagIds: ["c2"], tags: [{ id: "c2", name: "Casa Nova" }] }),
		);
		tx.objectStore("scoped-creditBooks").put(
			row("guest:a", "card", {
				charges: [],
				purchases: [{ id: "p", tagIds: [], tags: ["c1", "Livre"] }],
			}),
		);
		tx.objectStore("scoped-monthlyBudgets").put(
			row("guest:a", "b", { categoryId: "c2", id: "b", source: "TAG" }),
		);
		tx.objectStore("scoped-monthlyBudgets").put(
			row("guest:a", "n", { categoryId: null, id: "n", source: "CUSTOM" }),
		);
		await done;
		await upgradeTextTags(database);
		await upgradeTextTags(database);
		const reading = database.transaction([
			...stores.map(name => `scoped-${name}`),
			"application-upgrade",
		]);
		const get = (store: string, key: string) => requestResult(reading.objectStore(store).get(key));
		expect(await get("scoped-transactions", "guest:a\u0000t")).toMatchObject({
			data: { tags: ["Lazer", "Casa Nova"] },
			deleted: true,
			modifiedAt: 5,
		});
		expect((await get("scoped-transactions", "guest:a\u0000t")).data).not.toHaveProperty("tagIds");
		expect((await get("scoped-transactions", "guest:b\u0000t")).data.tags).toEqual(["Outro"]);
		expect((await get("scoped-recurrences", "guest:a\u0000r")).data).toEqual({
			id: "r",
			tags: ["Casa Nova"],
		});
		expect((await get("scoped-creditBooks", "guest:a\u0000card")).data.purchases[0]).toEqual({
			id: "p",
			tags: ["Lazer", "Livre"],
		});
		expect((await get("scoped-monthlyBudgets", "guest:a\u0000b")).data).toEqual({
			id: "b",
			source: "TAG",
			tag: "Casa Nova",
		});
		expect((await get("scoped-monthlyBudgets", "guest:a\u0000n")).data.tag).toBeNull();
		expect(await requestResult(reading.objectStore("scoped-categories").count())).toBe(0);
		expect(
			(await get("application-upgrade", "archive:scoped-categories:guest:a\u0000c1")).original.data
				.name,
		).toBe("  Lazer  ");
		expect(await get("application-upgrade", "text-tags")).toMatchObject({ status: "complete" });
	} finally {
		database.close();
	}
});
