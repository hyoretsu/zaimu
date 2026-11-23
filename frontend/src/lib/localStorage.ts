import { decimalToUnits, unitsToDecimal } from "@zaimu/finance/asset-amount";
import {
	type CreditBook,
	creditBookEntries,
	creditBookRewards,
	materializeBookInstallments,
	moneyCents,
	moveBookPurchase,
	removeRedundantStatementAmounts,
	replayCreditBook,
	synchronizeBookRefinancing,
} from "@zaimu/finance/credit-book";
import { currentDateKey } from "@zaimu/finance/credit-card";
import { resolveInstitutionCardRules } from "@zaimu/finance/institution-card-rules";
import { currencyScale, isCryptoAsset, roundMoney, toMinorUnits } from "@zaimu/finance/money";
import { pendingStatementPayments } from "@zaimu/finance/payment-suggestions";
import { recurrencePeriodStart } from "@zaimu/finance/recurrence";
import { financialDateKey, resolveTimeZone } from "@zaimu/finance/time-zone";
import { cardPaymentAmount } from "@zaimu/finance/transaction-money";
import type {
	CreditCard,
	CreditCardStatement,
	CreditPurchase,
	DebtPerson,
	FinancialAccount,
	Loan,
	LoanPayment,
	Store,
	StoredDebtEvent,
	Transaction,
} from "@/lib/api";
import { type CacheIdentity, getCurrentCacheIdentity } from "@/lib/query-cache";
import { fiatAccountBalance, normalizeAccountAssets, primaryCurrency } from "./account-assets";
import { calculateDebtSplit } from "./debt-split";
import { calculateFinancialAccountBalances } from "./financial-account";
import { requestResult, transactionDone } from "./idb";
import { loanAccountMovements } from "./loan-account-movements";
import type { MonthlyBudget } from "./monthly-budget";
import type { Recurrence, RecurrenceOccurrence } from "./recurrence";
import { validateTags } from "./tags";
import { cachedYieldCalendar } from "./yield-calendar";

const DB_NAME = "zaimu-local";
const DB_VERSION = 20;
/** Version that keyed holdings, adjustments and transaction sides by crypto network. */
const NETWORK_SCHEMA_VERSION = 19;

const LOCAL_STORES = {
	accounts: "accounts",
	creditBooks: "creditBooks",
	creditCardStatements: "creditCardStatements",
	creditCards: "creditCards",
	creditRefundReviews: "creditRefundReviews",
	debtEvents: "debtEvents",
	debtPeople: "debtPeople",
	loanPayments: "loanPayments",
	loans: "loans",
	meta: "meta",
	monthlyBudgets: "monthlyBudgets",
	recurrenceOccurrences: "recurrenceOccurrences",
	recurrences: "recurrences",
	stores: "stores",
	transactions: "transactions",
} as const;

type StoreDomain = keyof typeof LOCAL_STORES;
type ScopedStoreName = `scoped-${(typeof LOCAL_STORES)[StoreDomain]}`;
export type StorageOwner = CacheIdentity;

const scopedStoreName = (domain: StoreDomain): ScopedStoreName => `scoped-${LOCAL_STORES[domain]}`;

export interface LocalData<T> {
	data: T;
	deleted?: boolean;
	localId: string;
	modifiedAt: number;
	ownerKey: StorageOwner;
	scopedId: string;
	syncedAt?: number;
}

let db: IDBDatabase | null = null;
let dbInitializationPromise: Promise<IDBDatabase> | null = null;
let migrationPromise: Promise<void> | null = null;

const scopedId = (ownerKey: StorageOwner, localId: string) => `${ownerKey}\u0000${localId}`;

function requireOwner(ownerKey?: StorageOwner): StorageOwner {
	const capturedOwner = ownerKey ?? getCurrentCacheIdentity();
	if (!capturedOwner) throw new Error("Identidade local indisponível.");
	return capturedOwner;
}

async function runTransaction<T>(
	storeName: ScopedStoreName,
	mode: IDBTransactionMode,
	operation: (store: IDBObjectStore) => Promise<T>,
	databaseOverride?: IDBDatabase,
): Promise<T> {
	const database = databaseOverride ?? (await initLocalDb());
	const transaction = database.transaction(storeName, mode);
	const completion = transactionDone(transaction);
	try {
		const result = await operation(transaction.objectStore(storeName));
		await completion;
		return result;
	} catch (error) {
		try {
			transaction.abort();
		} catch {
			// Transaction may already be complete or aborted.
		}
		await completion.catch(() => undefined);
		throw error;
	}
}

function explicitOwner(data: unknown): StorageOwner | null {
	if (!data || typeof data !== "object") return null;
	const value = data as Record<string, unknown>;
	if (typeof value.userId === "string" && value.userId)
		return value.userId.startsWith("guest_") ? `guest:${value.userId}` : `user:${value.userId}`;
	if (typeof value.ownerId === "string" && value.ownerId) return `user:${value.ownerId}`;
	if (typeof value.guestId === "string" && value.guestId) return `guest:${value.guestId}`;
	return null;
}

async function openLocalDb(): Promise<IDBDatabase> {
	const database = await new Promise<IDBDatabase>((resolve, reject) => {
		let request = indexedDB.open(DB_NAME, DB_VERSION);
		request.onerror = () => {
			if (request.error?.name === "VersionError") {
				// Cleanup can advance the schema beyond this build's version.
				request = indexedDB.open(DB_NAME);
				request.onerror = () => reject(request.error);
				request.onsuccess = () => resolve(request.result);
			} else reject(request.error);
		};
		request.onblocked = () => reject(new Error("Banco local bloqueado por outra aba."));
		request.onsuccess = () => resolve(request.result);
		request.onupgradeneeded = event => {
			if (!request.result.objectStoreNames.contains("application-upgrade"))
				request.result.createObjectStore("application-upgrade", { keyPath: "id" });
			// Index-only upgrades must not replay already completed financial migrations.
			if (event.oldVersion < 13)
				request.transaction!.objectStore("application-upgrade").put({
					id: "state",
					status: event.oldVersion === 0 ? "complete" : "pending",
					version: 13,
				});
			if (event.oldVersion > 0)
				for (const domain of [
					"recurringPayments",
					"salaries",
					"subscriptions",
					"creditPurchases",
					"debts",
				]) {
					const name = `scoped-${domain}`;
					if (!request.result.objectStoreNames.contains(name))
						request.result
							.createObjectStore(name, { keyPath: "scopedId" })
							.createIndex("ownerKey", "ownerKey");
				}
			for (const domain of Object.keys(LOCAL_STORES) as StoreDomain[]) {
				const name = scopedStoreName(domain);
				const store = request.result.objectStoreNames.contains(name)
					? request.transaction!.objectStore(name)
					: request.result.createObjectStore(name, { keyPath: "scopedId" });
				// These single-field indexes have no readers; each added unnecessary write work.
				for (const index of ["syncedAt", "modifiedAt", "deleted"])
					if (store.indexNames.contains(index)) store.deleteIndex(index);
				if (!store.indexNames.contains("ownerKey")) store.createIndex("ownerKey", "ownerKey");
				if (!store.indexNames.contains("ownerModifiedAt"))
					store.createIndex("ownerModifiedAt", ["ownerKey", "modifiedAt"]);
				// Synced rows cached before holdings were keyed by network have no reader: drop them (the next sync
				// refills them). Guest rows exist only here and are normalized on read instead.
				if (event.oldVersion > 0 && event.oldVersion < NETWORK_SCHEMA_VERSION)
					store.openCursor().onsuccess = cursorEvent => {
						const cursor = (cursorEvent.target as IDBRequest<IDBCursorWithValue | null>).result;
						if (!cursor) return;
						if (String(cursor.value?.ownerKey ?? "").startsWith("user:")) cursor.delete();
						cursor.continue();
					};
				if (domain === "transactions" && !store.indexNames.contains("ownerDate"))
					store.createIndex("ownerDate", ["ownerKey", "data.date", "localId"]);
				// Card books only need the payments of their own card; rows without one are not indexed.
				if (domain === "transactions" && !store.indexNames.contains("ownerPaymentCard"))
					store.createIndex("ownerPaymentCard", ["ownerKey", "data.paymentCreditCardId"]);
				// Point lookups of everything linked to one recurrence; rows without a recurrence are not indexed.
				if (
					(domain === "transactions" || domain === "recurrenceOccurrences") &&
					!store.indexNames.contains("ownerRecurrence")
				)
					store.createIndex("ownerRecurrence", ["ownerKey", "data.recurrenceId"]);
			}
		};
	});
	database.onversionchange = () => {
		database.close();
		db = null;
		dbInitializationPromise = null;
		migrationPromise = null;
	};
	const tx = database.transaction("application-upgrade", "readonly");
	const state = await requestResult(tx.objectStore("application-upgrade").get("state"));
	migrationPromise =
		state?.status === "complete"
			? Promise.resolve()
			: import("./upgrades/local-upgrade").then(({ upgradeLocalDatabase }) =>
					upgradeLocalDatabase(database),
				);
	// Tags became plain text after the financial upgrade; this step has its own completion marker.
	migrationPromise = migrationPromise.then(() =>
		import("./upgrades/migrate-text-tags").then(({ upgradeTextTags }) => upgradeTextTags(database)),
	);
	try {
		await migrationPromise;
	} catch (error) {
		database.close();
		throw error;
	}
	const retired = Array.from(database.objectStoreNames).filter(
		name =>
			name !== "application-upgrade" &&
			!Object.values(LOCAL_STORES).some(domain => name === `scoped-${domain}`),
	);
	if (retired.length && database.version <= DB_VERSION) {
		database.close();
		const cleanup = indexedDB.open(DB_NAME, DB_VERSION + 1);
		cleanup.onupgradeneeded = () => {
			const tx = cleanup.transaction!;
			const state = tx.objectStore("application-upgrade").get("state");
			state.onsuccess = () => {
				if (state.result?.status !== "complete" || state.result.version !== 13) return;
				for (const name of retired) {
					const count = tx.objectStore(name).count();
					count.onsuccess = () => {
						// Retained legacy data must not block access to current stores.
						if (count.result === 0) cleanup.result.deleteObjectStore(name);
					};
				}
			};
		};
		cleanup.onblocked = () => {
			/* Other tabs close through onversionchange. */
		};
		const cleaned = await requestResult(cleanup);
		cleaned.onversionchange = () => {
			cleaned.close();
			db = null;
			dbInitializationPromise = null;
			migrationPromise = null;
		};
		db = cleaned;
		return cleaned;
	}
	db = database;
	return database;
}

export async function initLocalDb(): Promise<IDBDatabase> {
	if (db) {
		await migrationPromise;
		return db;
	}
	dbInitializationPromise ??= openLocalDb();
	try {
		return await dbInitializationPromise;
	} catch (error) {
		dbInitializationPromise = null;
		db = null;
		migrationPromise = null;
		throw error;
	}
}

export async function getAll<T>(domain: StoreDomain, ownerKey?: StorageOwner): Promise<LocalData<T>[]> {
	const owner = requireOwner(ownerKey);
	return runTransaction(scopedStoreName(domain), "readonly", async store => {
		const results = (await requestResult(store.index("ownerKey").getAll(owner))) as LocalData<T>[];
		return results
			.filter(item => !item.deleted)
			.map(item =>
				domain === "accounts"
					? {
							...item,
							data: normalizeAccountAssets(
								item.data as unknown as FinancialAccount,
							) as unknown as T,
						}
					: item,
			);
	});
}

/** Live rows linked to one recurrence, via the `ownerRecurrence` index when the schema has it. */
export async function getByRecurrenceId<T>(
	domain: "recurrenceOccurrences" | "transactions",
	recurrenceId: string,
	ownerKey?: StorageOwner,
): Promise<LocalData<T>[]> {
	const owner = requireOwner(ownerKey);
	return runTransaction(scopedStoreName(domain), "readonly", async store => {
		// A database advanced by the retired-store cleanup may lack the index: scan instead.
		if (!store.indexNames.contains("ownerRecurrence"))
			return ((await requestResult(store.index("ownerKey").getAll(owner))) as LocalData<T>[]).filter(
				item =>
					!item.deleted &&
					(item.data as { recurrenceId?: string | null }).recurrenceId === recurrenceId,
			);
		return (
			(await requestResult(
				store.index("ownerRecurrence").getAll([owner, recurrenceId]),
			)) as LocalData<T>[]
		).filter(item => !item.deleted);
	});
}

/** Rows of a transactions store paying one credit card, via `ownerPaymentCard` (scan when the index is missing). */
async function paymentRowsOfCard(
	store: IDBObjectStore,
	owner: StorageOwner,
	cardId: string,
): Promise<LocalData<Transaction>[]> {
	const rows = (await requestResult(
		store.indexNames.contains("ownerPaymentCard")
			? store.index("ownerPaymentCard").getAll([owner, cardId])
			: store.index("ownerKey").getAll(owner),
	)) as LocalData<Transaction>[];
	return rows.filter(row => !row.deleted && row.data.paymentCreditCardId === cardId);
}

/** Live transactions paying one credit card, without reading every transaction of the owner. */
export async function getPaymentsOfCreditCard(
	cardId: string,
	ownerKey?: StorageOwner,
): Promise<LocalData<Transaction>[]> {
	const owner = requireOwner(ownerKey);
	return runTransaction(scopedStoreName("transactions"), "readonly", store =>
		paymentRowsOfCard(store, owner, cardId),
	);
}

export async function getAllWithTombstones<T>(
	domain: StoreDomain,
	ownerKey?: StorageOwner,
): Promise<LocalData<T>[]> {
	const owner = requireOwner(ownerKey);
	return runTransaction(scopedStoreName(domain), "readonly", store =>
		requestResult(store.index("ownerKey").getAll(owner)),
	);
}

export async function getById<T>(
	domain: StoreDomain,
	localId: string,
	ownerKey?: StorageOwner,
): Promise<LocalData<T> | undefined> {
	const owner = requireOwner(ownerKey);
	return runTransaction(scopedStoreName(domain), "readonly", async store => {
		const result = (await requestResult(store.get(scopedId(owner, localId)))) as LocalData<T> | undefined;
		return result?.deleted
			? undefined
			: result && domain === "accounts"
				? {
						...result,
						data: normalizeAccountAssets(
							result.data as unknown as FinancialAccount,
						) as unknown as T,
					}
				: result;
	});
}

export async function put<T>(
	domain: StoreDomain,
	data: T,
	localId?: string,
	ownerKey?: StorageOwner,
): Promise<string> {
	const owner = requireOwner(ownerKey ?? explicitOwner(data) ?? undefined);
	const id = localId ?? crypto.randomUUID();
	const timestamp = Date.now();
	await runTransaction(scopedStoreName(domain), "readwrite", async store => {
		const existing =
			domain === "debtEvents" || domain === "monthlyBudgets" || domain === "accounts"
				? ((await requestResult(store.get(scopedId(owner, id)))) as
						LocalData<StoredDebtEvent> | undefined)
				: undefined;
		if (existing?.deleted) throw new Error("Lançamento excluído");
		const debtData = data as StoredDebtEvent;
		const nextData =
			domain === "debtEvents"
				? {
						...debtData,
						...(existing?.syncedAt
							? { baseUpdatedAt: existing.data.baseUpdatedAt ?? existing.data.updatedAt }
							: {}),
					}
				: domain === "accounts" && existing
					? {
							...data,
							balanceAdjustments: (existing.data as unknown as FinancialAccount)
								.balanceAdjustments,
						}
					: data;
		await requestResult(
			store.put({
				data: nextData,
				localId: id,
				modifiedAt: Math.max(timestamp, (existing?.modifiedAt ?? 0) + 1),
				ownerKey: owner,
				scopedId: scopedId(owner, id),
				...(domain === "debtEvents" || domain === "monthlyBudgets"
					? { syncedAt: existing?.syncedAt }
					: owner.startsWith("user:") && { syncedAt: timestamp }),
			}),
		);
	});
	if (["accounts", "transactions", "loanPayments"].includes(domain)) await reconcileLocalAdjustments(owner);
	return id;
}

export async function softDelete(
	domain: StoreDomain,
	localId: string,
	ownerKey?: StorageOwner,
): Promise<void> {
	const owner = requireOwner(ownerKey);
	if (domain === "transactions") {
		const database = await initLocalDb();
		const tx = database.transaction(["scoped-transactions", "scoped-recurrenceOccurrences"], "readwrite");
		const done = transactionDone(tx);
		const store = tx.objectStore("scoped-transactions");
		const item = (await requestResult(store.get(scopedId(owner, localId)))) as
			LocalData<Transaction> | undefined;
		if (item) {
			const occurrenceId =
				item.data.recurrenceId && item.data.recurrenceOccurrenceDate
					? `${item.data.recurrenceId}:${item.data.recurrenceOccurrenceDate.slice(0, 10)}`
					: null;
			if (occurrenceId) {
				const occurrences = tx.objectStore("scoped-recurrenceOccurrences");
				const occurrence = (await requestResult(occurrences.get(scopedId(owner, occurrenceId)))) as
					LocalData<RecurrenceOccurrence> | undefined;
				if (occurrence)
					await requestResult(
						occurrences.put({
							...occurrence,
							data: { ...occurrence.data, deletedAt: new Date().toISOString() },
							modifiedAt: Math.max(Date.now(), occurrence.modifiedAt + 1),
						}),
					);
			}
			if (owner.startsWith("user:")) await requestResult(store.delete(scopedId(owner, localId)));
			else
				await requestResult(
					store.put({
						...item,
						deleted: true,
						modifiedAt: Math.max(Date.now(), item.modifiedAt + 1),
					}),
				);
		}
		await done;
		await reconcileLocalAdjustments(owner);
		return;
	}
	await runTransaction(scopedStoreName(domain), "readwrite", async store => {
		const key = scopedId(owner, localId);
		if (
			owner.startsWith("user:") &&
			domain !== "debtEvents" &&
			domain !== "debtPeople" &&
			domain !== "monthlyBudgets"
		) {
			await requestResult(store.delete(key));
			return;
		}
		const item = (await requestResult(store.get(key))) as LocalData<unknown> | undefined;
		if (!item) return;
		await requestResult(
			store.put({ ...item, deleted: true, modifiedAt: Math.max(Date.now(), item.modifiedAt + 1) }),
		);
	});
	if (["accounts", "transactions", "loanPayments"].includes(domain)) await reconcileLocalAdjustments(owner);
}

export async function hardDelete(
	domain: StoreDomain,
	localId: string,
	ownerKey?: StorageOwner,
): Promise<void> {
	const owner = requireOwner(ownerKey);
	await runTransaction(scopedStoreName(domain), "readwrite", async store => {
		await requestResult(store.delete(scopedId(owner, localId)));
	});
	if (["accounts", "transactions", "loanPayments"].includes(domain)) await reconcileLocalAdjustments(owner);
}

export async function getModifiedSince<T>(
	domain: StoreDomain,
	since: number,
	ownerKey?: StorageOwner,
): Promise<LocalData<T>[]> {
	const owner = requireOwner(ownerKey);
	return runTransaction(scopedStoreName(domain), "readonly", async store => {
		const records = (await requestResult(
			store
				.index("ownerModifiedAt")
				.getAll(IDBKeyRange.bound([owner, since], [owner, Number.MAX_SAFE_INTEGER], true)),
		)) as LocalData<T>[];
		return records.filter(item => !item.deleted);
	});
}

function isLocallyModified(item: LocalData<unknown>): boolean {
	return item.syncedAt === undefined || item.modifiedAt > item.syncedAt;
}

/** Enqueue a bounded batch without one JS completion callback per stored record. */
async function writeRemoteBatch<T>(
	store: IDBObjectStore,
	items: SnapshotItem<T>[],
	existing: Map<string, LocalData<T>>,
	owner: StorageOwner,
): Promise<void> {
	for (let offset = 0; offset < items.length; offset += 1000) {
		let last: IDBRequest<IDBValidKey> | undefined;
		for (const item of items.slice(offset, offset + 1000)) {
			const current = existing.get(item.localId);
			if (current && isLocallyModified(current)) continue;
			const timestamp = item.syncedAt ?? Date.now();
			if (
				current &&
				!current.deleted &&
				current.syncedAt === timestamp &&
				JSON.stringify(current.data) === JSON.stringify(item.data)
			)
				continue;
			last = store.put({
				data: item.data,
				localId: item.localId,
				modifiedAt: timestamp,
				ownerKey: owner,
				scopedId: scopedId(owner, item.localId),
				syncedAt: timestamp,
			});
		}
		if (last) await requestResult(last);
	}
}

export async function bulkPut<T>(
	domain: StoreDomain,
	items: SnapshotItem<T>[],
	ownerKey?: StorageOwner,
): Promise<void> {
	const owner = requireOwner(ownerKey);
	await runTransaction(scopedStoreName(domain), "readwrite", async store => {
		const existing = (await requestResult(store.index("ownerKey").getAll(owner))) as LocalData<T>[];
		await writeRemoteBatch(store, items, new Map(existing.map(row => [row.localId, row])), owner);
	});
}

async function reconcileRemote<T>(
	domain: StoreDomain,
	items: SnapshotItem<T>[],
	belongsToSlice: (data: T) => boolean,
	ownerKey?: StorageOwner,
): Promise<void> {
	const owner = requireOwner(ownerKey);
	const remoteIds = new Set(items.map(item => item.localId));
	await runTransaction(scopedStoreName(domain), "readwrite", async store => {
		const existing = (await requestResult(store.index("ownerKey").getAll(owner))) as LocalData<T>[];
		let lastDeletion: IDBRequest<undefined> | undefined;
		for (const item of existing)
			if (belongsToSlice(item.data) && !remoteIds.has(item.localId) && !isLocallyModified(item))
				lastDeletion = store.delete(item.scopedId);
		if (lastDeletion) await requestResult(lastDeletion);
		await writeRemoteBatch(store, items, new Map(existing.map(row => [row.localId, row])), owner);
	});
}

export async function replaceRemoteSnapshot<T>(
	domain: StoreDomain,
	items: SnapshotItem<T>[],
	ownerKey?: StorageOwner,
): Promise<void> {
	await reconcileRemote(domain, items, () => true, ownerKey);
}

export async function replaceRemoteSlice<T>(
	domain: StoreDomain,
	items: SnapshotItem<T>[],
	belongsToSlice: (data: T) => boolean,
	ownerKey?: StorageOwner,
): Promise<void> {
	await reconcileRemote(domain, items, belongsToSlice, ownerKey);
}

export async function clearStore(domain: StoreDomain, ownerKey?: StorageOwner): Promise<void> {
	const owner = requireOwner(ownerKey);
	await runTransaction(scopedStoreName(domain), "readwrite", async store => {
		const keys = await requestResult(store.index("ownerKey").getAllKeys(owner));
		let last: IDBRequest<undefined> | undefined;
		for (const key of keys) last = store.delete(key);
		if (last) await requestResult(last);
	});
}

export async function clearAllLocalData(ownerKey?: StorageOwner): Promise<void> {
	const owner = requireOwner(ownerKey);
	for (const domain of Object.keys(LOCAL_STORES) as StoreDomain[]) await clearStore(domain, owner);
}

interface SnapshotItem<T> {
	data: T;
	localId: string;
	syncedAt?: number;
}

function createLocalStore<T>(domain: StoreDomain) {
	return {
		bulkPut: (items: SnapshotItem<T>[], owner?: StorageOwner) => bulkPut(domain, items, owner),
		clear: (owner?: StorageOwner) => clearStore(domain, owner),
		delete: (id: string, owner?: StorageOwner) => softDelete(domain, id, owner),
		getAll: (owner?: StorageOwner) => getAll<T>(domain, owner),
		getAllWithTombstones: (owner?: StorageOwner) => getAllWithTombstones<T>(domain, owner),
		getById: (id: string, owner?: StorageOwner) => getById<T>(domain, id, owner),
		getModifiedSince: (since: number, owner?: StorageOwner) => getModifiedSince<T>(domain, since, owner),
		put: (data: T, id?: string, owner?: StorageOwner) => put(domain, data, id, owner),
		replaceSlice: (
			items: SnapshotItem<T>[],
			belongsToSlice: (data: T) => boolean,
			owner?: StorageOwner,
		) => replaceRemoteSlice(domain, items, belongsToSlice, owner),
		replaceSnapshot: (items: SnapshotItem<T>[], owner?: StorageOwner) =>
			replaceRemoteSnapshot(domain, items, owner),
	};
}

export async function mutateLocalBalanceAdjustment(
	input: {
		id?: string;
		assetCode?: string;
		balance?: string | number;
		date?: string;
		financialAccountId?: string;
		networkId?: string | null;
	},
	remove = false,
) {
	const owner = requireOwner();
	const database = await initLocalDb();
	const tx = database.transaction("scoped-accounts", "readwrite");
	const done = transactionDone(tx);
	const id = input.id ?? crypto.randomUUID();
	// Recorded system yields from the earliest touched day onward were computed on the old balance.
	const staleFrom = new Map<string, string>();
	const markStale = (accountId: string, date: string) => {
		const key = date.slice(0, 10);
		const current = staleFrom.get(accountId);
		if (!current || key < current) staleFrom.set(accountId, key);
	};
	try {
		const store = tx.objectStore("scoped-accounts");
		const rows = (
			(await requestResult(store.index("ownerKey").getAll(owner))) as LocalData<FinancialAccount>[]
		)
			.filter(row => !row.deleted)
			.map(row => ({ ...row, data: normalizeAccountAssets(row.data) }));
		if (input.id && !rows.some(row => row.data.balanceAdjustments?.some(item => item.id === id)))
			throw new Error("Ajuste não encontrado");
		const target = rows.find(row => row.data.id === input.financialAccountId);
		if (!remove) {
			if (
				!target ||
				target.data.type === "CREDIT_CARD" ||
				(target.data.type === "REWARDS" && target.data.rewardsAccount?.kind !== "CASHBACK")
			)
				throw new Error("Selecione uma conta válida");
			const date = input.date ?? "";
			if (
				!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
				Number.isNaN(new Date(`${date}T12:00:00Z`).valueOf()) ||
				new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date
			)
				throw new Error("Informe uma data válida");
			const code = input.assetCode ?? primaryCurrency(target.data) ?? "BRL";
			if (input.balance == null || (isCryptoAsset(code) && typeof input.balance !== "string"))
				throw new Error("Informe um saldo decimal válido");
			decimalToUnits(String(input.balance), code);
			const networkId = input.networkId ?? null;
			if (
				target.data.type === "CRYPTO"
					? !networkId || !isCryptoAsset(code)
					: networkId || isCryptoAsset(code)
			)
				throw new Error(
					target.data.type === "CRYPTO"
						? "Informe um ativo cripto e sua rede"
						: "Ativos cripto exigem uma conta cripto",
				);
			if (
				target.data.balanceAdjustments?.some(
					item =>
						item.id !== id &&
						item.date.slice(0, 10) === date &&
						(item.assetCode ?? target.data.yieldCurrency) === code &&
						(item.networkId ?? null) === networkId,
				)
			)
				throw new Error("Já existe um ajuste nesta data para esta conta");
		}
		for (const row of rows)
			for (const item of row.data.balanceAdjustments ?? [])
				if (item.id === id) markStale(row.data.id, item.date);
		if (!remove && target && input.date) markStale(target.data.id, input.date);
		for (const row of rows) {
			const entries = (row.data.balanceAdjustments ?? []).filter(item => item.id !== id);
			if (!remove && row === target) {
				const assetCode = input.assetCode ?? row.data.yieldCurrency;
				if (!assetCode) throw new Error("Informe o ativo do ajuste");
				entries.push({
					assetCode,
					balance: unitsToDecimal(decimalToUnits(String(input.balance!), assetCode), assetCode),
					calculatedBalance: "0",
					createdAt: new Date().toISOString(),
					date: input.date!,
					financialAccountId: row.data.id,
					id,
					name: row.data.name,
					networkId: input.networkId ?? null,
				});
			}
			if (row !== target && entries.length === (row.data.balanceAdjustments ?? []).length) continue;
			await requestResult(
				store.put({
					...row,
					data: { ...row.data, balanceAdjustments: entries },
					modifiedAt: Math.max(Date.now(), row.modifiedAt + 1),
				}),
			);
		}
		await done;
	} catch (error) {
		try {
			tx.abort();
		} catch {}
		await done.catch(() => undefined);
		throw error;
	}
	await discardStaleLocalYields(staleFrom, owner);
	await reconcileLocalAdjustments(owner);
}

/** Guest yields are stored, so drop the system-generated ones the local calculation must regenerate. */
async function discardStaleLocalYields(staleFrom: ReadonlyMap<string, string>, owner: StorageOwner) {
	if (!staleFrom.size) return;
	const yields =
		((await localMeta.get("financial-account-yields", owner)) as
			import("./api").FinancialAccountYield[] | null) ?? [];
	const kept = yields.filter(entry => {
		const from = staleFrom.get(entry.financialAccountId);
		return (
			!from ||
			entry.kind !== "AUTOMATIC" ||
			entry.origin !== "SYSTEM" ||
			entry.isExcluded ||
			entry.date.slice(0, 10) < from
		);
	});
	if (kept.length !== yields.length) await localMeta.set("financial-account-yields", kept, owner);
}

/** Actual local writes only. IDB serializes source reads and checkpoint updates. */
export async function reconcileLocalAdjustments(ownerKey?: StorageOwner) {
	const owner = requireOwner(ownerKey);
	if (!owner.startsWith("guest:")) return;
	const database = await initLocalDb();
	const tx = database.transaction(
		[
			"scoped-accounts",
			"scoped-transactions",
			"scoped-creditBooks",
			"scoped-loanPayments",
			"scoped-meta",
		],
		"readwrite",
	);
	const done = transactionDone(tx);
	try {
		const rows = async <T>(store: string) =>
			(
				(await requestResult(tx.objectStore(store).index("ownerKey").getAll(owner))) as LocalData<T>[]
			).filter(row => !row.deleted);
		const accounts = (await rows<FinancialAccount>("scoped-accounts")).map(row => ({
			...row,
			data: normalizeAccountAssets(row.data),
		}));
		const movements = await rows<Transaction>("scoped-transactions");
		const books = await rows<CreditBook>("scoped-creditBooks");
		const loans = await rows<LoanPayment>("scoped-loanPayments");
		const yields = (await requestResult(
			tx.objectStore("scoped-meta").get(scopedId(owner, "financial-account-yields")),
		)) as LocalData<import("./api").FinancialAccountYield[]> | undefined;
		const redundant = new Set<string>();
		const checkpoints = new Map(
			accounts.flatMap(row =>
				(row.data.balanceAdjustments ?? []).map(
					item =>
						[
							item.id,
							{ currency: item.assetCode ?? primaryCurrency(row.data) ?? "BRL", item },
						] as const,
				),
			),
		);
		calculateFinancialAccountBalances(
			accounts.map(row => row.data),
			[...movements.map(row => row.data), ...loanAccountMovements(loans.map(row => row.data))],
			books.flatMap(row => creditBookRewards(row.data)),
			cachedYieldCalendar(),
			new Date(),
			yields?.data ?? [],
			(id, calculated, complete) => {
				const checkpoint = checkpoints.get(id)!;
				if (
					complete &&
					!isCryptoAsset(checkpoint.currency) &&
					Math.round(calculated * currencyScale(checkpoint.currency)) ===
						Math.round(Number(checkpoint.item.balance) * currencyScale(checkpoint.currency))
				)
					redundant.add(id);
			},
		);
		for (const row of accounts) {
			const remaining = row.data.balanceAdjustments?.filter(item => !redundant.has(item.id));
			if (remaining?.length === row.data.balanceAdjustments?.length) continue;
			await requestResult(
				tx.objectStore("scoped-accounts").put({
					...row,
					data: { ...row.data, balanceAdjustments: remaining },
					modifiedAt: Math.max(Date.now(), row.modifiedAt + 1),
				}),
			);
		}
		for (const row of books) {
			if (!row.data.statements.some(statement => statement.manualTotalAmount != null)) continue;
			const book = structuredClone(row.data);
			book.payments = movements
				.filter(item => item.data.paymentCreditCardId === book.card.id)
				.map(item => ({
					amount: cardPaymentAmount(item.data, book.card.currency),
					date: item.data.date.slice(0, 10),
					id: item.localId,
				}));
			if (!removeRedundantStatementAmounts(book).length) continue;
			await requestResult(
				tx
					.objectStore("scoped-creditBooks")
					.put({ ...row, data: book, modifiedAt: Math.max(Date.now(), row.modifiedAt + 1) }),
			);
		}
		await done;
	} catch (error) {
		try {
			tx.abort();
		} catch {}
		await done.catch(() => undefined);
		throw error;
	}
}

export const localAccounts = createLocalStore<FinancialAccount>("accounts");
export const localMonthlyBudgets = createLocalStore<MonthlyBudget>("monthlyBudgets");

/** Accept only revisions sent by this sync; keep edits made while the request was in flight. */
export async function acknowledgeMonthlyBudgetSync(
	sent: LocalData<MonthlyBudget>[],
	received: MonthlyBudget[],
	owner: StorageOwner,
) {
	await runTransaction(scopedStoreName("monthlyBudgets"), "readwrite", async store => {
		const existing = (await requestResult(
			store.index("ownerKey").getAll(owner),
		)) as LocalData<MonthlyBudget>[];
		const remote = new Map(received.map(budget => [budget.id, budget]));
		const sentById = new Map(sent.map(row => [row.localId, row]));
		const now = Date.now();
		for (const current of existing) {
			const source = sentById.get(current.localId);
			if (source ? current.modifiedAt !== source.modifiedAt : isLocallyModified(current)) continue;
			const budget = remote.get(current.localId);
			if (!budget) await requestResult(store.delete(current.scopedId));
			else
				await requestResult(
					store.put({ ...current, data: budget, deleted: false, modifiedAt: now, syncedAt: now }),
				);
			remote.delete(current.localId);
		}
		for (const budget of remote.values()) {
			if (existing.some(row => row.localId === budget.id)) continue;
			await requestResult(
				store.put({
					data: budget,
					localId: budget.id,
					modifiedAt: now,
					ownerKey: owner,
					scopedId: scopedId(owner, budget.id),
					syncedAt: now,
				}),
			);
		}
	});
}
export const localStores = createLocalStore<Store>("stores");
export const localTransactions = createLocalStore<Transaction>("transactions");
export const localLoanPayments = createLocalStore<LoanPayment>("loanPayments");
export const localLoans = createLocalStore<Loan>("loans");
export const localDebtEvents = createLocalStore<StoredDebtEvent>("debtEvents");
export const localDebtPeople = createLocalStore<DebtPerson>("debtPeople");
export const localRecurrences = createLocalStore<Recurrence>("recurrences");
export const localRecurrenceOccurrences = createLocalStore<RecurrenceOccurrence>("recurrenceOccurrences");
export const localCreditCards = createLocalStore<CreditCard>("creditCards");
export const localCreditCardStatements = createLocalStore<CreditCardStatement>("creditCardStatements");
export const localCreditBooks = createLocalStore<CreditBook>("creditBooks");
export async function acknowledgeCreditBookSync(
	sent: LocalData<CreditBook>[],
	received: CreditBook[],
	owner: StorageOwner,
) {
	await runTransaction("scoped-creditBooks", "readwrite", async store => {
		for (const book of received) {
			const id = scopedId(owner, book.card.id);
			const current = (await requestResult(store.get(id))) as LocalData<CreditBook> | undefined;
			const source = sent.find(row => row.localId === book.card.id);
			if (current && (!source || current.modifiedAt !== source.modifiedAt)) continue;
			const now = Date.now();
			await requestResult(
				store.put({
					data: book,
					localId: book.card.id,
					modifiedAt: now,
					ownerKey: owner,
					scopedId: id,
					syncedAt: now,
				}),
			);
		}
	});
}
export const localCreditRefundReviews = createLocalStore<{
	original: CreditPurchase;
	creditCardId: string;
	requiresRefundReview: boolean;
}>("creditRefundReviews");
/** Presentation-only entries; the flattened store is never written after migration. */
export const localCreditPurchases = {
	delete: async (id: string, owner?: StorageOwner) => {
		const row = await localCreditPurchases.getById(id, owner);
		if (!row) throw new Error("Compra não encontrada");
		await mutateLocalCreditBook(
			row.data.creditCardId!,
			book => {
				const purchaseId = row.data.purchaseId ?? row.data.parentId ?? row.data.id;
				book.deletedPurchaseIds = [...new Set([...(book.deletedPurchaseIds ?? []), purchaseId])];
				book.purchases = book.purchases.filter(p => p.id !== purchaseId);
				book.installments = book.installments.filter(i => i.purchaseId !== purchaseId);
				book.refunds = book.refunds.filter(r => r.purchaseId !== purchaseId);
			},
			owner,
		);
	},
	getAll: async (owner?: StorageOwner): Promise<LocalData<CreditPurchase>[]> =>
		(await localCreditBooks.getAll(owner)).flatMap(row =>
			creditBookEntries(row.data).map(entry => ({
				...row,
				data: toPurchasePresentation(entry),
				localId: entry.id,
				scopedId: scopedId(row.ownerKey, entry.id),
			})),
		),
	getById: async (id: string, owner?: StorageOwner) =>
		(await localCreditPurchases.getAll(owner)).find(row => row.localId === id),
};
export function toPurchasePresentation(entry: ReturnType<typeof creditBookEntries>[number]): CreditPurchase {
	return {
		...entry,
		cashbackAccountId: ("cashbackAccountId" in entry ? entry.cashbackAccountId : null) ?? undefined,
		cashbackAmount: ("cashbackAmount" in entry ? entry.cashbackAmount : null) ?? undefined,
		cashbackYieldPeriod: ("cashbackYieldPeriod" in entry ? entry.cashbackYieldPeriod : null) ?? undefined,
		cashbackYieldReferencePercentage:
			("cashbackYieldReferencePercentage" in entry ? entry.cashbackYieldReferencePercentage : null) ??
			undefined,
		cashbackYieldReferenceRate:
			("cashbackYieldReferenceRate" in entry ? entry.cashbackYieldReferenceRate : null) ?? undefined,
		creditCardId: "creditCardId" in entry ? entry.creditCardId : undefined,
		feeAmount: ("feeAmount" in entry ? entry.feeAmount : null) ?? undefined,
		feeDescription: ("feeDescription" in entry ? entry.feeDescription : null) ?? undefined,
		parentId: entry.parentId ?? undefined,
		purchaseId: entry.purchaseId ?? undefined,
		recurrenceId: ("recurrenceId" in entry ? entry.recurrenceId : null) ?? undefined,
		recurrenceOccurrenceDate:
			("recurrenceOccurrenceDate" in entry ? entry.recurrenceOccurrenceDate : null) ?? undefined,
		refinancingFeeAmount:
			("refinancingFeeAmount" in entry ? entry.refinancingFeeAmount : null) ?? undefined,
		refundOfPurchaseId: entry.refundOfPurchaseId ?? undefined,
		storeName: entry.storeName ?? undefined,
		tags: [...entry.tags],
		time: entry.time ?? null,
	};
}

/** Card mutations, institution policy and invoice balances commit on one IDB transaction. */
export async function mutateLocalCreditBook<T>(
	cardId: string,
	operation: (book: CreditBook) => T,
	ownerKey?: StorageOwner,
	reviewIdToDelete?: string,
	asOf?: string,
): Promise<T> {
	const owner = requireOwner(ownerKey);
	asOf ??= await localFinancialDate(owner);
	const database = await initLocalDb();
	const tx = database.transaction(
		[
			"scoped-creditBooks",
			"scoped-creditCards",
			"scoped-accounts",
			"scoped-transactions",
			"scoped-creditCardStatements",
			"scoped-creditRefundReviews",
			"scoped-meta",
			"scoped-debtPeople",
			"scoped-recurrences",
			"scoped-recurrenceOccurrences",
		],
		"readwrite",
	);
	const done = transactionDone(tx);
	try {
		const stored = (await requestResult(
			tx.objectStore("scoped-creditBooks").get(scopedId(owner, cardId)),
		)) as LocalData<CreditBook> | undefined;
		const cardRow = (await requestResult(
			tx.objectStore("scoped-creditCards").get(scopedId(owner, cardId)),
		)) as LocalData<CreditCard> | undefined;
		if (!cardRow || cardRow.deleted) throw new Error("Cartão não encontrado");
		const card = cardRow.data;
		const accountRow = (await requestResult(
			tx.objectStore("scoped-accounts").get(scopedId(owner, card.financialAccountId)),
		)) as LocalData<FinancialAccount> | undefined;
		const institutionId = accountRow?.data.institutionId ?? null;
		const policyKey = scopedId(owner, `refund-policy-${institutionId}`);
		const policy = institutionId
			? await requestResult(tx.objectStore("scoped-meta").get(policyKey))
			: null;
		const book: CreditBook = stored?.data ?? {
			card: {
				currency: card.currency ?? primaryCurrency(accountRow?.data) ?? "BRL",
				dueDay: card.dueDay,
				id: cardId,
				ignoreStatementsBefore: card.ignoreStatementsBefore?.slice(0, 10) ?? null,
				institutionId,
				refundPolicy: null,
				statementDay: card.statementDay,
				userId: owner.split(":").slice(1).join(":"),
				workingDueDate: resolveInstitutionCardRules(
					accountRow?.data.institution,
					accountRow?.data.cardRulesProfiles ?? accountRow?.data.institution?.cardRulesProfiles,
					accountRow?.data.institutionProfileChanges,
				).workingDueDate,
			},
			charges: [],
			installments: [],
			payments: [],
			purchases: [],
			refunds: [],
			statements: [],
		};
		Object.assign(book.card, {
			calendarHistory: card.calendarHistory ?? book.card.calendarHistory,
			dueDay: card.dueDay,
			ignoreStatementsBefore: card.ignoreStatementsBefore?.slice(0, 10) ?? null,
			installmentRemainderOnFirst:
				accountRow?.data.institution?.creditInstallmentRemainderOnFirst ?? false,
			institutionId,
			refundPolicy: policy?.data ?? book.card.refundPolicy,
			statementClosingInclusive: accountRow?.data.institution?.creditStatementClosingInclusive ?? false,
			statementDay: card.statementDay,
			workingDueDate: resolveInstitutionCardRules(
				accountRow?.data.institution,
				accountRow?.data.cardRulesProfiles ?? accountRow?.data.institution?.cardRulesProfiles,
				accountRow?.data.institutionProfileChanges,
			).workingDueDate,
		});
		book.payments = (await paymentRowsOfCard(tx.objectStore("scoped-transactions"), owner, cardId)).map(
			row => ({
				amount: cardPaymentAmount(row.data, book.card.currency),
				date: row.data.date.slice(0, 10),
				id: row.data.id,
			}),
		);
		const oldPolicy = book.card.refundPolicy;
		const previousBook = structuredClone(book);
		const result = operation(book);
		card.calendarHistory = book.card.calendarHistory;
		await requestResult(tx.objectStore("scoped-creditCards").put({ ...cardRow, data: card }));
		if (accountRow?.data.creditCard) {
			accountRow.data.creditCard.calendarHistory = book.card.calendarHistory;
			await requestResult(tx.objectStore("scoped-accounts").put(accountRow));
		}

		synchronizeBookRefinancing(book, previousBook);
		for (const p of book.purchases) {
			if (p.userId !== book.card.userId || p.creditCardId !== cardId)
				throw new Error("Titularidade da compra inválida");
			validateTags(p.tags);
			for (const [store, id] of [
				["scoped-accounts", p.cashbackAccountId],
				["scoped-recurrences", p.recurrenceId],
			] as const)
				if (id && !(await requestResult(tx.objectStore(store).get(scopedId(owner, id)))))
					throw new Error("Vínculo indisponível");
			if (p.debtSplitRule) {
				if (
					!calculateDebtSplit(
						p.totalAmountCents / currencyScale(book.card.currency),
						p.debtSplitRule,
						book.card.currency,
					)
				)
					throw new Error("Rateio inválido");
				for (const participant of p.debtSplitRule.participants)
					if (
						!(await requestResult(
							tx
								.objectStore("scoped-debtPeople")
								.get(scopedId(owner, participant.debtPersonId)),
						))
					)
						throw new Error("Pessoa da dívida indisponível");
			}
		}
		removeRedundantStatementAmounts(book, asOf);
		materializeBookInstallments(book, asOf);
		if (institutionId && oldPolicy !== book.card.refundPolicy)
			await requestResult(
				tx.objectStore("scoped-meta").put({
					data: book.card.refundPolicy,
					localId: `refund-policy-${institutionId}`,
					modifiedAt: Date.now(),
					ownerKey: owner,
					scopedId: policyKey,
				}),
			);
		for (const removed of stored?.data.purchases ?? [])
			if (
				removed.recurrenceId &&
				removed.recurrenceOccurrenceDate &&
				!book.purchases.some(p => p.id === removed.id)
			) {
				const occurrences = tx.objectStore("scoped-recurrenceOccurrences");
				const identity = `${removed.recurrenceId}:${removed.recurrenceOccurrenceDate}`;
				const row = (await requestResult(occurrences.get(scopedId(owner, identity)))) as
					LocalData<RecurrenceOccurrence> | undefined;
				if (row)
					await requestResult(
						occurrences.put({
							...row,
							data: { ...row.data, deletedAt: new Date().toISOString() },
							modifiedAt: Math.max(Date.now(), row.modifiedAt + 1),
						}),
					);
			}
		const now = Math.max(Date.now(), (stored?.modifiedAt ?? 0) + 1);
		await requestResult(
			tx.objectStore("scoped-creditBooks").put({
				...stored,
				data: book,
				localId: cardId,
				modifiedAt: now,
				ownerKey: owner,
				scopedId: scopedId(owner, cardId),
			}),
		);
		if (reviewIdToDelete)
			await requestResult(
				tx.objectStore("scoped-creditRefundReviews").delete(scopedId(owner, reviewIdToDelete)),
			);
		for (const s of replayCreditBook(book).statements.filter(s =>
			book.statements.some(old => old.id === s.id),
		))
			await requestResult(
				tx.objectStore("scoped-creditCardStatements").put({
					data: { ...s, totalAmount: Number(s.totalAmount) + s.chargesAmount },
					localId: s.id,
					modifiedAt: now,
					ownerKey: owner,
					scopedId: scopedId(owner, s.id),
				}),
			);
		await done;
		await reconcileLocalAdjustments(owner);
		return result;
	} catch (error) {
		try {
			tx.abort();
		} catch {}
		await done.catch(() => undefined);
		throw error;
	}
}

export async function transferLocalCreditBookPurchase(
	sourceCardId: string,
	destinationCardId: string,
	purchaseId: string,
	update: (book: CreditBook, card: CreditCard) => void,
) {
	const owner = requireOwner();
	const asOf = await localFinancialDate(owner);
	const [source, destination] = await Promise.all([
		readLocalCreditBook(sourceCardId, owner),
		readLocalCreditBook(destinationCardId, owner),
	]);
	const database = await initLocalDb();
	const tx = database.transaction(
		["scoped-creditBooks", "scoped-creditCards", "scoped-creditCardStatements", "scoped-transactions"],
		"readwrite",
	);
	const done = transactionDone(tx);
	try {
		const store = tx.objectStore("scoped-creditBooks");
		const [sourceRow, destinationRow, cardRow] = await Promise.all([
			requestResult(store.get(scopedId(owner, sourceCardId))) as Promise<
				LocalData<CreditBook> | undefined
			>,
			requestResult(store.get(scopedId(owner, destinationCardId))) as Promise<
				LocalData<CreditBook> | undefined
			>,
			requestResult(
				tx.objectStore("scoped-creditCards").get(scopedId(owner, destinationCardId)),
			) as Promise<LocalData<CreditCard> | undefined>,
		]);
		if (!cardRow || cardRow.deleted) throw new Error("Cartão de destino não encontrado");
		// Refresh ledger contents inside the write transaction so concurrent edits survive.
		if (sourceRow && !sourceRow.deleted)
			Object.assign(source, { ...structuredClone(sourceRow.data), card: source.card });
		if (destinationRow && !destinationRow.deleted)
			Object.assign(destination, { ...structuredClone(destinationRow.data), card: destination.card });
		for (const book of [source, destination])
			book.payments = (
				await paymentRowsOfCard(tx.objectStore("scoped-transactions"), owner, book.card.id)
			).map(row => ({
				amount: cardPaymentAmount(row.data, book.card.currency),
				date: row.data.date.slice(0, 10),
				id: row.data.id,
			}));
		moveBookPurchase(source, destination, purchaseId);
		update(destination, cardRow.data);
		materializeBookInstallments(source, asOf);
		materializeBookInstallments(destination, asOf);
		const now = Date.now();
		for (const [id, book, previous] of [
			[sourceCardId, source, sourceRow],
			[destinationCardId, destination, destinationRow],
		] as const) {
			removeRedundantStatementAmounts(book);
			await requestResult(
				store.put({
					...previous,
					data: book,
					localId: id,
					modifiedAt: Math.max(now, (previous?.modifiedAt ?? 0) + 1),
					ownerKey: owner,
					scopedId: scopedId(owner, id),
				}),
			);
			for (const statement of replayCreditBook(book).statements.filter(item =>
				book.statements.some(saved => saved.id === item.id),
			))
				await requestResult(
					tx.objectStore("scoped-creditCardStatements").put({
						data: {
							...statement,
							totalAmount: Number(statement.totalAmount) + statement.chargesAmount,
						},
						localId: statement.id,
						modifiedAt: now,
						ownerKey: owner,
						scopedId: scopedId(owner, statement.id),
					}),
				);
		}
		await done;
	} catch (error) {
		try {
			tx.abort();
		} catch {}
		await done.catch(() => undefined);
		throw error;
	}
}
export async function readLocalCreditBook(
	cardId: string,
	owner?: StorageOwner,
	/** Rows from one shared `localTransactions.getAll(owner)` read, to avoid re-reading per card. */
	preloadedTransactions?: Awaited<ReturnType<typeof localTransactions.getAll>>,
): Promise<CreditBook> {
	const [stored, cardRow, transactions] = await Promise.all([
		localCreditBooks.getById(cardId, owner),
		localCreditCards.getById(cardId, owner),
		preloadedTransactions ?? getPaymentsOfCreditCard(cardId, owner),
	]);
	if (!cardRow || cardRow.deleted) throw new Error("Cartão não encontrado");
	const card = cardRow.data;
	const account = (await localAccounts.getById(card.financialAccountId, owner))?.data;
	const institutionId = account?.institutionId ?? null;
	const policy = institutionId ? await localMeta.get(`refund-policy-${institutionId}`, owner) : null;
	const book: CreditBook =
		stored && !stored.deleted
			? structuredClone(stored.data)
			: {
					card: {
						currency: card.currency ?? "BRL",
						dueDay: card.dueDay,
						id: cardId,
						ignoreStatementsBefore: card.ignoreStatementsBefore?.slice(0, 10) ?? null,
						institutionId,
						refundPolicy: null,
						statementDay: card.statementDay,
						userId: requireOwner(owner).split(":").slice(1).join(":"),
						workingDueDate: resolveInstitutionCardRules(
							account?.institution,
							account?.cardRulesProfiles ?? account?.institution?.cardRulesProfiles,
							account?.institutionProfileChanges,
						).workingDueDate,
					},
					charges: [],
					installments: [],
					payments: [],
					purchases: [],
					refunds: [],
					statements: [],
				};
	Object.assign(book.card, {
		calendarHistory: card.calendarHistory ?? book.card.calendarHistory,
		currency: card.currency ?? book.card.currency ?? "BRL",
		dueDay: card.dueDay,
		ignoreStatementsBefore: card.ignoreStatementsBefore?.slice(0, 10) ?? null,
		installmentRemainderOnFirst: account?.institution?.creditInstallmentRemainderOnFirst ?? false,
		institutionId,
		refundPolicy: policy ?? book.card.refundPolicy,
		statementClosingInclusive: account?.institution?.creditStatementClosingInclusive ?? false,
		statementDay: card.statementDay,
		workingDueDate: resolveInstitutionCardRules(
			account?.institution,
			account?.cardRulesProfiles ?? account?.institution?.cardRulesProfiles,
			account?.institutionProfileChanges,
		).workingDueDate,
	});
	book.payments = transactions
		.filter(row => !row.deleted && row.data.paymentCreditCardId === cardId)
		.map(row => ({
			amount: cardPaymentAmount(row.data, book.card.currency),
			date: row.data.date.slice(0, 10),
			id: row.data.id,
		}));
	const rewardAccounts = new Map(
		(await localAccounts.getAll(owner)).map(row => [row.data.id, primaryCurrency(row.data) ?? "BRL"]),
	);
	for (const purchase of book.purchases)
		if (purchase.cashbackAccountId)
			purchase.cashbackCurrency ??= rewardAccounts.get(purchase.cashbackAccountId);
	return book;
}

export const localMeta = {
	get: async (key: string, ownerKey?: StorageOwner): Promise<unknown> => {
		const owner = requireOwner(ownerKey);
		return runTransaction(scopedStoreName("meta"), "readonly", async store => {
			const result = (await requestResult(store.get(scopedId(owner, key)))) as
				LocalData<unknown> | undefined;
			return result?.data;
		});
	},
	set: async (key: string, value: unknown, ownerKey?: StorageOwner): Promise<void> => {
		const owner = requireOwner(ownerKey);
		await runTransaction(scopedStoreName("meta"), "readwrite", async store => {
			await requestResult(
				store.put({
					data: value,
					localId: key,
					modifiedAt: Date.now(),
					ownerKey: owner,
					scopedId: scopedId(owner, key),
				}),
			);
		});
		if (key === "financial-account-yields") await reconcileLocalAdjustments(owner);
	},
};

/** Lifecycle materialization is separate from pure reads and preserves synced clocks when unchanged. */
export async function materializeLocalCreditBooks(owner: StorageOwner, asOf?: string) {
	asOf ??= await localFinancialDate(owner);
	let changed = 0;
	for (const row of await localCreditBooks.getAll(owner)) {
		const book = structuredClone(row.data);
		const count = book.installments.length;
		removeRedundantStatementAmounts(book, asOf);
		materializeBookInstallments(book, asOf);
		if (book.installments.length === count) continue;
		await mutateLocalCreditBook(row.localId, () => undefined, owner, undefined, asOf);
		changed++;
	}
	return changed;
}

/** One IndexedDB transaction commits an occurrence, its financial effects and cursor. */
export async function commitLocalRecurrenceChanges(
	owner: StorageOwner,
	expected: LocalData<Recurrence>,
	recurrence: Recurrence,
	occurrences: RecurrenceOccurrence[],
	transactions: Transaction[],
	book?: CreditBook,
	expectedBook?: LocalData<CreditBook>,
	expectedTransactions: LocalData<Transaction>[] = [],
) {
	const database = await initLocalDb();
	const tx = database.transaction(
		["scoped-recurrences", "scoped-recurrenceOccurrences", "scoped-transactions", "scoped-creditBooks"],
		"readwrite",
	);
	const done = transactionDone(tx);
	try {
		const store = tx.objectStore("scoped-recurrences");
		const current = (await requestResult(store.get(expected.scopedId))) as
			LocalData<Recurrence> | undefined;
		if (
			!current ||
			current.deleted ||
			current.modifiedAt !== expected.modifiedAt ||
			JSON.stringify(current.data) !== JSON.stringify(expected.data)
		)
			throw new Error("Recorrência mudou durante processamento. Tente novamente.");
		if (book) {
			const currentBook = await requestResult(
				tx.objectStore("scoped-creditBooks").get(scopedId(owner, book.card.id)),
			);
			if (JSON.stringify(currentBook) !== JSON.stringify(expectedBook))
				throw new Error("Cartão mudou durante processamento. Tente novamente.");
		}
		for (const expectedTransaction of expectedTransactions) {
			const currentTransaction = await requestResult(
				tx.objectStore("scoped-transactions").get(expectedTransaction.scopedId),
			);
			if (JSON.stringify(currentTransaction) !== JSON.stringify(expectedTransaction))
				throw new Error("Transação mudou durante processamento. Tente novamente.");
		}
		const now = Math.max(Date.now(), expected.modifiedAt + 1);
		const wrap = (data: unknown, localId: string) => ({
			data,
			localId,
			modifiedAt: now,
			ownerKey: owner,
			scopedId: scopedId(owner, localId),
		});
		const storedOccurrences = (await requestResult(
			tx.objectStore("scoped-recurrenceOccurrences").index("ownerKey").getAll(owner),
		)) as LocalData<RecurrenceOccurrence>[];
		const periods = new Set(
			storedOccurrences
				.filter(row => row.ownerKey === owner && row.data.recurrenceId === recurrence.id)
				.map(row => recurrencePeriodStart(recurrence.unit, row.data.date)),
		);
		for (const occurrence of occurrences) {
			const period = recurrencePeriodStart(recurrence.unit, occurrence.date);
			if (periods.has(period)) throw new Error("Ocorrência já processada.");
			periods.add(period);
			if (
				await requestResult(
					tx.objectStore("scoped-recurrenceOccurrences").get(scopedId(owner, occurrence.id)),
				)
			)
				throw new Error("Ocorrência já processada.");
			await requestResult(
				tx.objectStore("scoped-recurrenceOccurrences").put(wrap(occurrence, occurrence.id)),
			);
		}
		for (const transaction of transactions)
			await requestResult(tx.objectStore("scoped-transactions").put(wrap(transaction, transaction.id)));
		if (book) await requestResult(tx.objectStore("scoped-creditBooks").put(wrap(book, book.card.id)));
		await requestResult(store.put(wrap(recurrence, recurrence.id)));
	} catch (error) {
		tx.abort();
		await done.catch(() => undefined);
		throw error;
	}
	await done;
}

/** Acknowledge exact sent revisions; remap legacy collisions without overwriting newer edits. */
export async function acknowledgeRecurrenceSync(
	sent: LocalData<Recurrence>[],
	received: Recurrence[],
	sentOccurrences: LocalData<RecurrenceOccurrence>[],
	receivedOccurrences: RecurrenceOccurrence[],
	owner: StorageOwner,
) {
	const database = await initLocalDb();
	const tx = database.transaction(
		["scoped-recurrences", "scoped-recurrenceOccurrences", "scoped-transactions", "scoped-creditBooks"],
		"readwrite",
	);
	const done = transactionDone(tx);
	try {
		const mappings = new Map<string, string>();
		const store = tx.objectStore("scoped-recurrences");
		for (const recurrence of received) {
			const source = sent.find(row => row.data.id === recurrence.id);
			if (source) mappings.set(source.localId, recurrence.id);
			const current = (await requestResult(
				store.get(scopedId(owner, source?.localId ?? recurrence.id)),
			)) as LocalData<Recurrence> | undefined;
			const unchanged =
				!current ||
				(source &&
					current.modifiedAt === source.modifiedAt &&
					JSON.stringify(current.data) === JSON.stringify(source.data));
			const now = Date.now();
			const data = unchanged ? recurrence : { ...current!.data, id: recurrence.id };
			if (source && source.localId !== recurrence.id)
				await requestResult(store.delete(scopedId(owner, source.localId)));
			await requestResult(
				store.put({
					...(unchanged ? {} : current),
					data,
					localId: recurrence.id,
					ownerKey: owner,
					scopedId: scopedId(owner, recurrence.id),
					...(unchanged
						? { modifiedAt: now, syncedAt: now }
						: { modifiedAt: Math.max(now, (current?.modifiedAt ?? 0) + 1) }),
				}),
			);
		}
		const occurrences = tx.objectStore("scoped-recurrenceOccurrences");
		for (const row of (await requestResult(
			occurrences.index("ownerKey").getAll(owner),
		)) as LocalData<RecurrenceOccurrence>[]) {
			const id = mappings.get(row.data.recurrenceId);
			if (!id || id === row.data.recurrenceId) continue;
			const localId = `${id}:${row.data.date}`;
			await requestResult(occurrences.delete(row.scopedId));
			await requestResult(
				occurrences.put({
					...row,
					data: { ...row.data, id: localId, recurrenceId: id },
					localId,
					scopedId: scopedId(owner, localId),
				}),
			);
		}
		for (const data of receivedOccurrences) {
			const source = sentOccurrences.find(
				row =>
					(mappings.get(row.data.recurrenceId) ?? row.data.recurrenceId) === data.recurrenceId &&
					row.data.date === data.date,
			);
			const current = (await requestResult(occurrences.get(scopedId(owner, data.id)))) as
				LocalData<RecurrenceOccurrence> | undefined;
			if (current && (!source || current.modifiedAt !== source.modifiedAt)) continue;
			const now = Date.now();
			await requestResult(
				occurrences.put({
					data,
					localId: data.id,
					modifiedAt: now,
					ownerKey: owner,
					scopedId: scopedId(owner, data.id),
					syncedAt: now,
				}),
			);
		}
		for (const row of (await requestResult(
			tx.objectStore("scoped-transactions").index("ownerKey").getAll(owner),
		)) as LocalData<Transaction>[])
			if (row.data.recurrenceId && mappings.get(row.data.recurrenceId) !== undefined) {
				const recurrenceId = mappings.get(row.data.recurrenceId)!;
				if (recurrenceId !== row.data.recurrenceId)
					await requestResult(
						tx
							.objectStore("scoped-transactions")
							.put({ ...row, data: { ...row.data, recurrenceId } }),
					);
			}
		for (const row of (await requestResult(
			tx.objectStore("scoped-creditBooks").index("ownerKey").getAll(owner),
		)) as LocalData<CreditBook>[]) {
			const purchases = row.data.purchases.map(p =>
				p.recurrenceId && mappings.has(p.recurrenceId)
					? { ...p, recurrenceId: mappings.get(p.recurrenceId)! }
					: p,
			);
			if (JSON.stringify(purchases) !== JSON.stringify(row.data.purchases))
				await requestResult(
					tx.objectStore("scoped-creditBooks").put({ ...row, data: { ...row.data, purchases } }),
				);
		}
	} catch (error) {
		tx.abort();
		await done.catch(() => undefined);
		throw error;
	}
	await done;
}

/** Deletion and detachment share the same local boundary as occurrence creation. */
export async function deleteLocalRecurrence(owner: StorageOwner, id: string, removeConcrete: boolean) {
	const database = await initLocalDb();
	const tx = database.transaction(
		["scoped-recurrences", "scoped-recurrenceOccurrences", "scoped-transactions", "scoped-creditBooks"],
		"readwrite",
	);
	const done = transactionDone(tx);
	const now = Date.now();
	try {
		const store = tx.objectStore("scoped-recurrences");
		const record = (await requestResult(store.get(scopedId(owner, id)))) as
			LocalData<Recurrence> | undefined;
		if (!record) {
			await done;
			return;
		}
		const transactions = tx.objectStore("scoped-transactions");
		for (const row of (await requestResult(
			transactions.index("ownerKey").getAll(owner),
		)) as LocalData<Transaction>[])
			if (row.data.recurrenceId === id) {
				const data = { ...row.data, recurrenceId: undefined, recurrenceOccurrenceDate: undefined };
				if (removeConcrete && owner.startsWith("user:"))
					await requestResult(transactions.delete(row.scopedId));
				else
					await requestResult(
						transactions.put({
							...row,
							data,
							deleted: row.deleted || removeConcrete,
							modifiedAt: Math.max(now, row.modifiedAt + 1),
						}),
					);
			}
		const books = tx.objectStore("scoped-creditBooks");
		for (const row of (await requestResult(
			books.index("ownerKey").getAll(owner),
		)) as LocalData<CreditBook>[]) {
			const linked = new Set(row.data.purchases.filter(p => p.recurrenceId === id).map(p => p.id));
			if (!linked.size) continue;
			const book = structuredClone(row.data);
			if (removeConcrete) {
				book.deletedPurchaseIds = [...new Set([...(book.deletedPurchaseIds ?? []), ...linked])];
				book.purchases = book.purchases.filter(p => !linked.has(p.id));
				book.installments = book.installments.filter(i => !linked.has(i.purchaseId));
				book.refunds = book.refunds.filter(r => !linked.has(r.purchaseId));
			} else
				for (const purchase of book.purchases)
					if (linked.has(purchase.id)) {
						purchase.recurrenceId = null;
						purchase.recurrenceOccurrenceDate = null;
					}
			synchronizeBookRefinancing(book, row.data);
			await requestResult(
				books.put({ ...row, data: book, modifiedAt: Math.max(now, row.modifiedAt + 1) }),
			);
		}
		const occurrences = tx.objectStore("scoped-recurrenceOccurrences");
		for (const row of (await requestResult(
			occurrences.index("ownerKey").getAll(owner),
		)) as LocalData<RecurrenceOccurrence>[])
			if (row.data.recurrenceId === id) {
				if (owner.startsWith("user:")) await requestResult(occurrences.delete(row.scopedId));
				else
					await requestResult(
						occurrences.put({
							...row,
							deleted: true,
							modifiedAt: Math.max(now, row.modifiedAt + 1),
						}),
					);
			}
		if (owner.startsWith("user:")) await requestResult(store.delete(record.scopedId));
		else
			await requestResult(
				store.put({ ...record, deleted: true, modifiedAt: Math.max(now, record.modifiedAt + 1) }),
			);
	} catch (error) {
		tx.abort();
		await done.catch(() => undefined);
		throw error;
	}
	await done;
}

export async function createLocalLoanWithPayments(
	loan: Loan,
	payments: LoanPayment[],
	ownerKey?: StorageOwner,
) {
	const owner = requireOwner(ownerKey);
	const database = await initLocalDb();
	const tx = database.transaction(["scoped-loans", "scoped-loanPayments"], "readwrite");
	const done = transactionDone(tx);
	const now = Date.now();
	const wrap = (data: Loan | LoanPayment) => ({
		createdAt: now,
		data,
		localId: data.id,
		modifiedAt: now,
		ownerKey: owner,
		scopedId: scopedId(owner, data.id),
	});
	tx.objectStore("scoped-loans").put(wrap(loan));
	for (const payment of payments) tx.objectStore("scoped-loanPayments").put(wrap(payment));
	await done;
}

export async function payLocalLoanInstallment(
	loanId: string,
	number: number,
	paidDate: string,
	financialAccountId?: string,
	ownerKey?: StorageOwner,
	booking?: {
		accountCurrency: string | null;
		accountAmounts: Record<string, number | null>;
		financialAccountId?: string;
	},
) {
	validateLoanPaidDate(paidDate);
	const owner = requireOwner(ownerKey);
	const database = await initLocalDb();
	const tx = database.transaction("scoped-loanPayments", "readwrite");
	const done = transactionDone(tx);
	const store = tx.objectStore("scoped-loanPayments");
	try {
		const rows = (await requestResult(store.index("ownerKey").getAll(owner))) as LocalData<LoanPayment>[];
		const record = rows.find(
			row => !row.deleted && row.data.loanId === loanId && row.data.installmentNumber === number,
		);
		if (!record || record.data.paidDate) throw new Error("Parcela indisponível para pagamento");
		const accountAmount = booking?.accountAmounts[record.data.id];
		if (booking && accountAmount === undefined)
			throw new Error("Parcela mudou durante conversão; tente novamente");
		const updated = {
			...record.data,
			financialAccountId,
			paidDate,
			...(booking && { accountAmount, accountCurrency: booking.accountCurrency }),
		};
		store.put({ ...record, data: updated, modifiedAt: Math.max(Date.now(), record.modifiedAt + 1) });
		await done;
		return updated;
	} catch (error) {
		tx.abort();
		await done.catch(() => undefined);
		throw error;
	}
}

export async function advanceLocalLoanInstallments(
	loanId: string,
	count: number,
	advanceType: "FRONT" | "BACK",
	paidDate: string,
	ownerKey?: StorageOwner,
	booking?: {
		accountCurrency: string | null;
		accountAmounts: Record<string, number | null>;
		financialAccountId?: string;
	},
) {
	const owner = requireOwner(ownerKey);
	validateLoanPaidDate(paidDate);
	if (advanceType !== "FRONT" && advanceType !== "BACK") throw new Error("Tipo de antecipação inválido");
	if (!Number.isSafeInteger(count) || count < 1) throw new Error("Quantidade inválida");
	const database = await initLocalDb();
	const tx = database.transaction("scoped-loanPayments", "readwrite");
	const done = transactionDone(tx);
	const store = tx.objectStore("scoped-loanPayments");
	try {
		const rows = (
			(await requestResult(store.index("ownerKey").getAll(owner))) as LocalData<LoanPayment>[]
		)
			.filter(row => !row.deleted && row.data.loanId === loanId && !row.data.paidDate)
			.sort((a, b) =>
				advanceType === "FRONT"
					? a.data.installmentNumber - b.data.installmentNumber
					: b.data.installmentNumber - a.data.installmentNumber,
			)
			.slice(0, count);
		if (!rows.length) throw new Error("Não há parcelas pendentes");
		if (booking && rows.some(row => booking.accountAmounts[row.data.id] === undefined))
			throw new Error("Parcelas mudaram durante conversão; tente novamente");
		for (const row of rows)
			store.put({
				...row,
				data: {
					...row.data,
					advanceType,
					isAdvanced: true,
					paidDate,
					...(booking && {
						accountAmount: booking.accountAmounts[row.data.id],
						accountCurrency: booking.accountCurrency,
						financialAccountId: booking.financialAccountId,
					}),
				},
				modifiedAt: Math.max(Date.now(), row.modifiedAt + 1),
			});
		await done;
		return {
			advancedInstallments: rows.length,
			advanceType,
			totalPaid: rows.reduce((sum, row) => sum + row.data.totalPaid, 0),
		};
	} catch (error) {
		tx.abort();
		await done.catch(() => undefined);
		throw error;
	}
}

function validateLoanPaidDate(value: string) {
	if (
		!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
		!Number.isFinite(Date.parse(value)) ||
		new Date(value).toISOString().slice(0, 10) !== value
	)
		throw new Error("Data inválida");
}

/** Capture sent clocks before the request so concurrent local edits survive acknowledgement. */
export async function acknowledgeDebtEventSync(
	sent: LocalData<StoredDebtEvent>[],
	remote: StoredDebtEvent[],
	ownerKey: StorageOwner,
) {
	await runTransaction("scoped-debtEvents", "readwrite", async store => {
		for (const data of remote) {
			const key = scopedId(ownerKey, data.id);
			const current = (await requestResult(store.get(key))) as LocalData<StoredDebtEvent> | undefined;
			const previous = sent.find(row => row.localId === data.id);
			if (
				current &&
				(!previous ||
					current.modifiedAt !== previous.modifiedAt ||
					current.deleted !== previous.deleted)
			)
				continue;
			const clock = current?.modifiedAt ?? Date.now();
			await requestResult(
				store.put({
					data,
					deleted: Boolean(data.deletedAt),
					localId: data.id,
					modifiedAt: clock,
					ownerKey,
					scopedId: key,
					syncedAt: clock,
				}),
			);
		}
	});
}

export async function createLocalDebtOrigins(events: StoredDebtEvent[], ownerKey?: StorageOwner) {
	const owner = requireOwner(ownerKey);
	await runTransaction("scoped-debtEvents", "readwrite", async store => {
		for (const data of events) {
			const key = scopedId(owner, data.id);
			if (await requestResult(store.get(key))) throw new Error("Origem já existe");
			await requestResult(
				store.put({ data, localId: data.id, modifiedAt: Date.now(), ownerKey: owner, scopedId: key }),
			);
		}
	});
}

export async function saveLocalAccountDefaults(
	account: FinancialAccount,
	options: {
		create?: boolean;
		isPrimary?: boolean;
		isDefaultCard?: boolean;
		isDefaultForStatements?: boolean;
	} = {},
) {
	const owner = requireOwner();
	const database = await initLocalDb();
	const tx = database.transaction("scoped-accounts", "readwrite");
	const done = transactionDone(tx);
	try {
		const store = tx.objectStore("scoped-accounts");
		const rows = (await requestResult(
			store.index("ownerKey").getAll(owner),
		)) as LocalData<FinancialAccount>[];
		const eligible = !account.isHidden && ["CHECKING", "CASH"].includes(account.type);
		const statementEligible =
			!account.isHidden && ["CHECKING", "CASH", "SAVINGS", "INVESTMENT"].includes(account.type);
		const cardEligible = !account.isHidden && account.type === "CREDIT_CARD";
		if ((!eligible && options.isPrimary) || (!statementEligible && options.isDefaultForStatements))
			throw new Error("Selecione uma conta corrente ou dinheiro disponível");
		if (!cardEligible && options.isDefaultCard)
			throw new Error("Selecione um cartão de crédito disponível");
		const previous = rows.find(row => row.localId === account.id);
		const updated = {
			...account,
			isDefaultCard: cardEligible && (options.isDefaultCard ?? previous?.data.isDefaultCard ?? false),
			isDefaultForStatements:
				statementEligible &&
				(options.isDefaultForStatements ?? previous?.data.isDefaultForStatements ?? false),
			isPrimary:
				eligible &&
				((options.create && !rows.some(row => !row.deleted && row.data.isPrimary)) ||
					(options.isPrimary ?? previous?.data.isPrimary ?? false)),
		};
		for (const row of rows) {
			if (row.localId === account.id) continue;
			if (
				!(updated.isPrimary && row.data.isPrimary) &&
				!(updated.isDefaultCard && row.data.isDefaultCard) &&
				!(updated.isDefaultForStatements && row.data.isDefaultForStatements)
			)
				continue;
			await requestResult(
				store.put({
					...row,
					data: {
						...row.data,
						isDefaultCard: updated.isDefaultCard ? false : row.data.isDefaultCard,
						isDefaultForStatements: updated.isDefaultForStatements
							? false
							: row.data.isDefaultForStatements,
						isPrimary: updated.isPrimary ? false : row.data.isPrimary,
					},
					modifiedAt: Date.now(),
					syncedAt: undefined,
				}),
			);
		}
		await requestResult(
			store.put({
				...previous,
				data: updated,
				localId: account.id,
				modifiedAt: Date.now(),
				ownerKey: owner,
				scopedId: scopedId(owner, account.id),
				syncedAt: undefined,
			}),
		);
		await done;
		return updated;
	} catch (error) {
		tx.abort();
		await done.catch(() => undefined);
		throw error;
	}
}

export async function setLocalDefaultCard(accountId: string | null) {
	const owner = requireOwner();
	const database = await initLocalDb();
	const tx = database.transaction("scoped-accounts", "readwrite");
	const done = transactionDone(tx);
	try {
		const store = tx.objectStore("scoped-accounts");
		const rows = (await requestResult(
			store.index("ownerKey").getAll(owner),
		)) as LocalData<FinancialAccount>[];
		if (
			accountId &&
			!rows.some(
				row =>
					row.localId === accountId &&
					!row.deleted &&
					!row.data.isHidden &&
					row.data.type === "CREDIT_CARD",
			)
		)
			throw new Error("Selecione um cartão de crédito disponível");
		for (const row of rows) {
			await requestResult(
				store.put({
					...row,
					data: { ...row.data, isDefaultCard: row.localId === accountId },
					modifiedAt: Date.now(),
					syncedAt: undefined,
				}),
			);
		}
		await done;
		return { financialAccountId: accountId };
	} catch (error) {
		tx.abort();
		await done.catch(() => undefined);
		throw error;
	}
}

export async function setLocalPrimaryAccount(accountId: string | null) {
	const owner = requireOwner();
	const database = await initLocalDb();
	const tx = database.transaction("scoped-accounts", "readwrite");
	const done = transactionDone(tx);
	try {
		const store = tx.objectStore("scoped-accounts");
		const rows = (await requestResult(
			store.index("ownerKey").getAll(owner),
		)) as LocalData<FinancialAccount>[];
		if (
			accountId &&
			!rows.some(
				row =>
					row.localId === accountId &&
					!row.deleted &&
					!row.data.isHidden &&
					["CHECKING", "CASH"].includes(row.data.type),
			)
		)
			throw new Error("Selecione uma conta corrente ou dinheiro disponível");
		for (const row of rows) {
			await requestResult(
				store.put({
					...row,
					data: { ...row.data, isPrimary: row.localId === accountId },
					modifiedAt: Date.now(),
					syncedAt: undefined,
				}),
			);
		}
		await done;
		return { financialAccountId: accountId };
	} catch (error) {
		tx.abort();
		await done.catch(() => undefined);
		throw error;
	}
}

export async function confirmLocalSuggestedPayment(
	cardId: string,
	input: {
		accountAmount?: number;
		amount: number;
		attemptId: string;
		date: string;
		financialAccountId: string;
		statementId: string;
	},
) {
	const owner = requireOwner();
	const database = await initLocalDb();
	const tx = database.transaction(
		["scoped-accounts", "scoped-transactions", "scoped-creditBooks", "scoped-creditCards", "scoped-meta"],
		"readwrite",
	);
	const done = transactionDone(tx);
	try {
		const getRows = async <T>(name: string) =>
			(
				(await requestResult(tx.objectStore(name).index("ownerKey").getAll(owner))) as LocalData<T>[]
			).filter(row => !row.deleted);
		const transactions = await getRows<Transaction>("scoped-transactions");
		const previous = transactions.find(row => row.localId === input.attemptId)?.data;
		if (previous) {
			if (isCryptoAsset(previous.paymentCurrency ?? "BRL"))
				throw new Error("Pagamento de cartão exige moeda fiduciária");
			if (
				previous.paymentCreditCardId !== cardId ||
				previous.originFinancialAccountId !== input.financialAccountId ||
				moneyCents(
					Number(previous.paymentAmount ?? previous.amount),
					1,
					previous.paymentCurrency ?? "BRL",
				) !== moneyCents(input.amount, 1, previous.paymentCurrency ?? "BRL") ||
				(input.accountAmount != null && previous.amount !== input.accountAmount) ||
				previous.date.slice(0, 10) !== input.date
			)
				throw new Error("Tentativa de pagamento já utilizada");
			await done;
			return { transaction: previous };
		}
		const accounts = (await getRows<FinancialAccount>("scoped-accounts")).map(row => ({
			...row,
			data: normalizeAccountAssets(row.data),
		}));
		const cards = await getRows<CreditCard>("scoped-creditCards");
		const books = await getRows<CreditBook>("scoped-creditBooks");
		const card = cards.find(row => row.localId === cardId)?.data;
		const storedBook = books.find(row => row.localId === cardId)?.data;
		const account = accounts.find(row => row.localId === input.financialAccountId)?.data;
		if (!card || !storedBook) throw new Error("Cartão indisponível");
		if (!account || account.isHidden || ["CREDIT_CARD", "REWARDS"].includes(account.type))
			throw new Error("Conta pagadora indisponível");
		const book = structuredClone(storedBook);
		book.payments = transactions
			.filter(row => row.data.paymentCreditCardId === cardId)
			.map(row => ({
				amount: cardPaymentAmount(row.data, book.card.currency),
				date: row.data.date.slice(0, 10),
				id: row.localId,
			}));
		const suggestion = pendingStatementPayments(book).find(row => row.statementId === input.statementId);
		if (!suggestion || !Number.isFinite(input.amount) || !(input.amount > 0))
			throw new Error("Saldo da fatura mudou. Revise o pagamento novamente");
		const meta = tx.objectStore("scoped-meta");

		const yieldData = (await requestResult(meta.get(scopedId(owner, "financial-account-yields")))) as
			LocalData<import("./api").FinancialAccountYield[]> | undefined;
		const balance = calculateFinancialAccountBalances(
			accounts.map(row => row.data),
			transactions.map(row => row.data),
			books.flatMap(row => creditBookRewards(row.data)),
			cachedYieldCalendar(),
			new Date(`${input.date}T12:00:00`),
			yieldData?.data ?? [],
		).find(row => row.id === account.id);
		const debitAmount =
			input.accountAmount ??
			((primaryCurrency(account) ?? "BRL") === (book.card.currency ?? "BRL")
				? input.amount
				: Number.NaN);
		toMinorUnits(debitAmount, primaryCurrency(account) ?? "BRL", 1);
		if (
			input.date <= currentDateKey() &&
			toMinorUnits(
				roundMoney(
					Math.max(0, balance ? fiatAccountBalance(balance) : 0),
					primaryCurrency(account) ?? "BRL",
				),
				primaryCurrency(account) ?? "BRL",
			) < toMinorUnits(debitAmount, primaryCurrency(account) ?? "BRL", 1)
		)
			throw new Error("Saldo insuficiente na conta pagadora na data informada");
		const transaction: Transaction = {
			amount: debitAmount,
			bookingCurrency: primaryCurrency(account) ?? "BRL",
			createdAt: new Date().toISOString(),
			currency: primaryCurrency(account) ?? "BRL",
			date: input.date,
			id: input.attemptId,
			originalAmount: debitAmount,
			originFinancialAccountId: input.financialAccountId,
			paymentAmount: input.amount,
			paymentCreditCardId: cardId,
			paymentCurrency: book.card.currency ?? "BRL",
			type: "EXPENSE",
		};
		await requestResult(
			tx.objectStore("scoped-transactions").put({
				data: transaction,
				localId: transaction.id,
				modifiedAt: Date.now(),
				ownerKey: owner,
				scopedId: scopedId(owner, transaction.id),
			}),
		);
		await done;
		return { transaction };
	} catch (error) {
		tx.abort();
		await done.catch(() => undefined);
		throw error;
	}
}

/** Resolve the owner's civil date without relying on the browser's timezone. */
export async function localFinancialDate(owner: StorageOwner, now = new Date()): Promise<string> {
	const [country, preference] = await Promise.all([
		localMeta.get("country-preference", owner),
		localMeta.get("time-zone-preference", owner),
	]);
	return financialDateKey(
		now,
		resolveTimeZone(
			typeof preference === "string" ? preference : null,
			typeof country === "string" ? country : null,
		),
	);
}

/** Atomically replace compatibility projections and aggregates, including both ends of refinancing. */
export async function commitLocalLoanContracts(
	changes: { loan: Loan; payments: LoanPayment[]; expectedRevision: number | null }[],
	ownerKey: StorageOwner,
	disbursement?: Transaction,
) {
	const owner = requireOwner(ownerKey);
	const database = await initLocalDb();
	const tx = database.transaction(
		["scoped-loans", "scoped-loanPayments", "scoped-transactions"],
		"readwrite",
	);
	const done = transactionDone(tx);
	try {
		const store = tx.objectStore("scoped-loans");
		const paymentStore = tx.objectStore("scoped-loanPayments");
		for (const change of changes) {
			const existing = await requestResult<LocalData<Loan> | undefined>(
				store.get(scopedId(owner, change.loan.id)),
			);
			if (
				change.expectedRevision === null
					? !!existing
					: !existing || (existing.data.contractBook?.revision ?? 1) !== change.expectedRevision
			)
				throw new Error("Contrato mudou; revise operação");
		}
		const existingLoans = await requestResult<LocalData<Loan>[]>(store.index("ownerKey").getAll(owner));
		const merged = new Map(existingLoans.map(row => [row.data.id, row.data]));
		for (const change of changes) merged.set(change.loan.id, change.loan);
		const linked = new Set<string>();
		for (const loan of merged.values()) {
			const id = loan.contractBook?.disbursementTransactionId;
			if (id) {
				if (linked.has(id)) throw new Error("Crédito já associado a outro empréstimo");
				linked.add(id);
			}
		}
		const now = Date.now();
		const wrap = (data: Loan | LoanPayment | Transaction) => ({
			data,
			localId: data.id,
			modifiedAt: now,
			ownerKey: owner,
			scopedId: scopedId(owner, data.id),
		});
		const old = await requestResult<LocalData<LoanPayment>[]>(
			paymentStore.index("ownerKey").getAll(owner),
		);
		const ids = new Set(changes.map(row => row.loan.id));
		for (const row of old) if (ids.has(row.data.loanId)) paymentStore.delete(row.scopedId);
		for (const change of changes) {
			store.put(wrap(change.loan));
			for (const row of change.payments) paymentStore.put(wrap(row));
		}
		if (disbursement) tx.objectStore("scoped-transactions").put(wrap(disbursement));
		await done;
	} catch (error) {
		tx.abort();
		await done.catch(() => undefined);
		throw error;
	}
}
export function commitLocalLoanContract(
	loan: Loan,
	payments: LoanPayment[],
	expectedRevision: number | null,
	ownerKey: StorageOwner,
	disbursement?: Transaction,
) {
	return commitLocalLoanContracts([{ expectedRevision, loan, payments }], ownerKey, disbursement);
}
