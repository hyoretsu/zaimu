import { ownerKey, writableRows } from "./ownership";

/**
 * Narrows a create-form picker to the chosen owner: `""` keeps the user's own rows,
 * an owner id keeps that owner's rows the user can write to.
 */
export const rowsOwnedBy = <T extends object>(rows: readonly T[], ownerId: string) =>
	writableRows(rows).filter(row => ownerKey(row) === ownerId);
