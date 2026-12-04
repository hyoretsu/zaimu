import { getDebtSplitInput, replaceDebtSplit } from "~/modules/debts/application/debt-splits";
import { getTagsByEntity, replaceEntityTags } from "~/modules/tags/application/tag-assignments";
import { queryRaw } from "~/shared/infra/sql";
import { getStoredRecurrence } from "./recurrences";

const sources = {
	PURCHASE: {
		amount: "totalAmount",
		edited: `"editedFields"`,
		entityType: "CREDIT_CARD_IMPORT_ITEM",
		table: "CreditCardImportItem",
	},
	TRANSACTION: {
		amount: "amount",
		edited: `'[]'::json`,
		entityType: "TRANSACTION_IMPORT_ITEM",
		table: "TransactionImportItem",
	},
} as const;

/**
 * Gives a pending import item the data a generated occurrence would carry: name, store, tags and debt split.
 * Fields the user already edited on the item keep their value, like an override over the recurrence's.
 */
export async function applyRecurrenceToImportItem(
	userId: string,
	recurrenceId: string,
	kind: keyof typeof sources,
	itemId: string,
) {
	const recurrence = await getStoredRecurrence(userId, recurrenceId);
	const source = sources[kind];
	const [item] = await queryRaw<{
		amount: number | string;
		description: string;
		edited: string[];
		storeName: null | string;
	}>(
		`SELECT "${source.amount}" AS "amount","description","storeName",${source.edited} AS "edited" FROM "${source.table}" WHERE "id"=$1`,
		[itemId],
	);
	const edited = new Set(item?.edited ?? []);
	const applied = {
		description: edited.has("description") ? item!.description : recurrence.name,
		storeName: edited.has("storeName") ? item!.storeName : (recurrence.storeName ?? null),
	};
	if (!item) return applied;
	await queryRaw(`UPDATE "${source.table}" SET "description"=$1,"storeName"=$2 WHERE "id"=$3`, [
		applied.description,
		applied.storeName,
		itemId,
	]);
	if (!edited.has("tags"))
		await replaceEntityTags({
			entityIds: [itemId],
			entityType: source.entityType,
			tags: (await getTagsByEntity("RECURRENCE", [recurrenceId])).get(recurrenceId) ?? [],
			userId,
		});
	if (edited.has("debtSplit")) return applied;
	if (recurrence.movement === "TRANSFER" || recurrence.movement === "CARD_PAYMENT") return applied;
	await replaceDebtSplit({
		amount: Number(item.amount),
		split: (await getDebtSplitInput({ recurrenceId })) ?? null,
		target:
			kind === "PURCHASE" ? { creditCardImportItemId: itemId } : { transactionImportItemId: itemId },
		userId,
	});
	return applied;
}
