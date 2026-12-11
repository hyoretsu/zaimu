import { normalizeStoreName } from "~/modules/stores/domain/normalize-store-name";
import { HttpException } from "~/shared/errors";
import { queryRaw } from "~/shared/infra/sql";

/** A store-restricted card (e.g. iFood "Peça Agora, Pague Depois") may only point at a store of its owner. */
export async function assertOwnedStore(storeId: string, userId: string) {
	const [store] = await queryRaw<{ id: string }>(`SELECT id FROM "Store" WHERE id=$1 AND "userId"=$2`, [
		storeId,
		userId,
	]);
	if (!store) throw new HttpException("Loja não encontrada", 404);
}

/**
 * Manual purchases on a store-restricted card use the card's store; another store is refused. Imported
 * statement purchases carry bank-provided names and are not checked here. Returns the name to store.
 */
export async function resolveRestrictedStoreName(
	cardId: string,
	storeName: string | null | undefined,
): Promise<string | null> {
	const [restriction] = await queryRaw<{ name: string; normalizedName: string }>(
		`SELECT s."name", s."normalizedName" FROM "CreditCard" c JOIN "Store" s ON s.id=c."restrictedStoreId" WHERE c.id=$1`,
		[cardId],
	);
	if (!restriction) return storeName ?? null;
	const requested = storeName ? normalizeStoreName(storeName).normalizedName : "";
	if (requested && requested !== restriction.normalizedName)
		throw new HttpException(`Este cartão só aceita compras em ${restriction.name}`, 400);
	return restriction.name;
}
