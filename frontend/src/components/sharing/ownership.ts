export interface Ownable {
	access?: "EDIT" | "OWNER" | "VIEW";
	ownerId?: string;
}

/** Absent `access` means the signed-in user's own record. */
export const isReadOnly = (row?: Ownable | null) => row?.access === "VIEW";

/** True for records that belong to another Zaimu user. */
export const isForeign = (row?: Ownable | null): row is Required<Ownable> =>
	Boolean(row?.ownerId) && Boolean(row?.access) && row?.access !== "OWNER";

const asOwnable = (row?: object | null) => (row ?? undefined) as Ownable | undefined;

/** Key identifying who owns a record; own records share the empty key. */
export const ownerKey = (row?: object | null) => {
	const ownable = asOwnable(row);
	return isForeign(ownable) ? ownable!.ownerId! : "";
};

/** Pickers used by create/edit forms only offer records the user can write to. */
export const writableRows = <T extends object>(rows: readonly T[]) =>
	rows.filter(row => !isReadOnly(asOwnable(row)));

/** The backend rejects records mixing items of different owners, so narrow a picker to the reference's owner. */
export const sameOwnerRows = <T extends object>(rows: readonly T[], reference?: object | null) =>
	reference ? rows.filter(row => ownerKey(row) === ownerKey(reference)) : rows;

/** Splits rows by owner, the user's own rows first, then each sharer in first-seen order. */
export const groupRowsByOwner = <T extends object>(rows: readonly T[]) => {
	const groups = new Map<string, T[]>();
	for (const row of rows) {
		const key = ownerKey(row);
		groups.set(key, [...(groups.get(key) ?? []), row]);
	}
	return [...groups.entries()]
		.map(([ownerId, items]) => ({ items, ownerId }))
		.toSorted((left, right) => Number(left.ownerId !== "") - Number(right.ownerId !== ""));
};
