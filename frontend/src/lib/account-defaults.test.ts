import { expect, test } from "bun:test";
import { saveAccountDefaults } from "./account-defaults";

test("retry after a partial account defaults save applies only the missing step", async () => {
	const records = [
		{ id: "card", isDefaultCard: false, isDefaultForStatements: false, isPrimary: false },
		{ id: "checking", isDefaultForStatements: false, isPrimary: false },
		{ id: "savings", isDefaultForStatements: false, isPrimary: true },
	];
	let statementWrites = 0;
	let primaryWrites = 0;
	let cardWrites = 0;
	let failPrimary = true;
	const accounts = {
		getAll: async () => records.map(record => ({ ...record })),
		setDefaultCard: async (id: string | null) => {
			cardWrites++;
			for (const record of records) record.isDefaultCard = record.id === id;
		},
		setPrimary: async (id: string | null) => {
			primaryWrites++;
			if (failPrimary) {
				failPrimary = false;
				throw new Error("Primary account temporarily unavailable");
			}
			for (const record of records) record.isPrimary = record.id === id;
		},
		update: async (id: string, input: { isDefaultForStatements: boolean }) => {
			statementWrites++;
			for (const record of records)
				record.isDefaultForStatements = record.id === id && input.isDefaultForStatements;
		},
	};
	const draft = { cardId: "card", primaryId: "checking", statementId: "checking" };
	await expect(saveAccountDefaults(draft, accounts)).rejects.toThrow("temporarily unavailable");
	await saveAccountDefaults(draft, accounts);
	expect(statementWrites).toBe(1);
	expect(primaryWrites).toBe(2);
	expect(cardWrites).toBe(1);
	expect(records[0]?.isDefaultCard).toBeTrue();
	expect(records[1]?.isPrimary).toBeTrue();
	expect(records[1]?.isDefaultForStatements).toBeTrue();
});
