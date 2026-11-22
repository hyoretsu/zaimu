import { expect, test } from "bun:test";
import { resolvePlaceholderOriginals } from "./placeholder-originals";

const placeholder = {
	description: "CINEPOLIS",
	externalId: "p",
	installments: 1,
	placeholderOriginal: true,
	purchaseDate: "2025-11-09",
};
const financing = {
	description: "FIN CINEPOLIS · IOF R$ 0,18",
	externalId: "f",
	financingSourceExternalId: "p",
	installments: 16,
	purchaseDate: "2025-11-09",
	reconciledCreditPurchaseId: null,
};

test("keeps the placeholder original when none exists", () => {
	expect(resolvePlaceholderOriginals([financing, placeholder], [])).toHaveLength(2);
});

test("uses the single existing original of the same merchant", () => {
	const result = resolvePlaceholderOriginals(
		[{ ...financing }, placeholder],
		[
			{
				description: "Cinepolis Operadora",
				externalId: "real",
				installments: 1,
				purchaseDate: "2025-10-17",
				totalAmount: 105,
			},
		],
	);
	expect(result).toEqual([{ ...financing, financingSourceExternalId: "real" }]);
});

test("drops the placeholder when the financing is already reconciled", () => {
	const result = resolvePlaceholderOriginals(
		[{ ...financing, reconciledCreditPurchaseId: "root" }, placeholder],
		[],
	);
	expect(result).toHaveLength(1);
	expect((result[0] as { financingSourceExternalId?: string }).financingSourceExternalId).toBeUndefined();
});
