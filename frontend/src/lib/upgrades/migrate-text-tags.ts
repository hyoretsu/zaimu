import { requestResult, transactionDone } from "../idb";
import { normalizeTag } from "../tags";
import type { LegacyCategory } from "./legacy-contracts";

export const TEXT_TAGS_UPGRADE_ID = "text-tags";

type Row = { data?: unknown; ownerKey?: string } & Record<string, unknown>;
type Names = Map<string, string>;

/** Tag texts of a legacy record: referenced category ids resolve to names, objects to their name, texts stay. */
function textTags(value: Record<string, unknown>, own: Names | undefined, all: Names): string[] {
	const tags = new Set<string>();
	const add = (candidate: unknown, isId: boolean) => {
		const raw =
			typeof candidate === "string"
				? (own?.get(candidate) ?? all.get(candidate) ?? (isId ? "" : candidate))
				: candidate &&
					  typeof candidate === "object" &&
					  typeof (candidate as { name?: unknown }).name === "string"
					? (candidate as { name: string }).name
					: "";
		const tag = normalizeTag(raw);
		if (tag) tags.add(tag);
	};
	if (Array.isArray(value.tagIds)) for (const id of value.tagIds) add(id, true);
	if (Array.isArray(value.tags)) for (const tag of value.tags) add(tag, false);
	return [...tags];
}

function convertRecord(value: unknown, own: Names | undefined, all: Names): unknown {
	if (!value || typeof value !== "object") return value;
	const record = value as Record<string, unknown>;
	if (!("tagIds" in record) && !("tags" in record)) return value;
	const { tagIds: _tagIds, ...rest } = record;
	return { ...rest, tags: textTags(record, own, all) };
}

/** Pure conversion of one stored row: entity tags (and credit book purchases/charges) become texts. */
export function convertTextTagRow(store: string, row: Row, names: Map<string, Names>, all: Names): Row {
	const own = row.ownerKey ? names.get(row.ownerKey) : undefined;
	const data = row.data as Record<string, unknown> | undefined;
	if (!data || typeof data !== "object") return row;
	if (store === "scoped-monthlyBudgets") {
		const { categoryId, ...rest } = data;
		if (typeof categoryId !== "string" && "tag" in data) return row;
		const name =
			typeof categoryId === "string" ? (own?.get(categoryId) ?? all.get(categoryId)) : undefined;
		return { ...row, data: { ...rest, tag: rest.tag ?? (name ? normalizeTag(name) : null) } };
	}
	if (store === "scoped-creditBooks") {
		const convert = (items: unknown) =>
			Array.isArray(items) ? items.map(item => convertRecord(item, own, all)) : items;
		return {
			...row,
			data: { ...data, charges: convert(data.charges), purchases: convert(data.purchases) },
		};
	}
	return { ...row, data: convertRecord(data, own, all) };
}

/**
 * Legacy guest/offline data referenced categories by id. Tags are texts now: resolve every reference to the
 * category name, turn budget category ids into tag texts and retire the categories store (kept archived).
 */
export async function upgradeTextTags(database: IDBDatabase): Promise<void> {
	const present = (name: string) => database.objectStoreNames.contains(name);
	const stores = [
		"scoped-categories",
		"scoped-creditBooks",
		"scoped-monthlyBudgets",
		"scoped-recurrences",
		"scoped-transactions",
	].filter(present);
	const tx = database.transaction(["application-upgrade", ...stores], "readwrite");
	const done = transactionDone(tx);
	try {
		const state = tx.objectStore("application-upgrade");
		if (await requestResult(state.get(TEXT_TAGS_UPGRADE_ID))) {
			await done;
			return;
		}
		const names = new Map<string, Names>();
		const all: Names = new Map();
		const categories = present("scoped-categories")
			? ((await requestResult(tx.objectStore("scoped-categories").getAll())) as Array<{
					data?: LegacyCategory;
					ownerKey?: string;
					scopedId?: string;
				}>)
			: [];
		for (const row of categories) {
			if (!row.data?.id || typeof row.data.name !== "string") continue;
			const owned = names.get(row.ownerKey ?? "") ?? new Map<string, string>();
			owned.set(row.data.id, row.data.name);
			names.set(row.ownerKey ?? "", owned);
			all.set(row.data.id, row.data.name);
		}
		for (const name of stores.filter(name => name !== "scoped-categories")) {
			const store = tx.objectStore(name);
			for (const row of (await requestResult(store.getAll())) as Row[]) {
				const converted = convertTextTagRow(name, row, names, all);
				if (converted !== row) await requestResult(store.put(converted));
			}
		}
		if (present("scoped-categories")) {
			const store = tx.objectStore("scoped-categories");
			for (const row of categories) {
				const id = `archive:scoped-categories:${row.scopedId}`;
				if (!(await requestResult(state.get(id))))
					await requestResult(state.put({ id, original: row, store: "scoped-categories" }));
			}
			await requestResult(store.clear());
		}
		await requestResult(state.put({ id: TEXT_TAGS_UPGRADE_ID, status: "complete" }));
		await done;
	} catch (error) {
		try {
			tx.abort();
		} catch {}
		await done.catch(() => undefined);
		throw error;
	}
}
