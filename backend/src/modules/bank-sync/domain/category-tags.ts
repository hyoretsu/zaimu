// Provider category references (Plaid-style, e.g. FOOD_AND_DRINK_FAST_FOOD) mapped to Zaimu tags.
// Tags are plain text in the user's language, so each key is translated by the user's country at write time.
type TagKey =
	| "bankFees"
	| "education"
	| "food"
	| "games"
	| "health"
	| "home"
	| "insurance"
	| "leisure"
	| "loans"
	| "salary"
	| "shopping"
	| "taxes"
	| "transport"
	| "utilities";

const LABELS: Record<"en" | "pt", Record<TagKey, string>> = {
	en: {
		bankFees: "Bank fees",
		education: "Education",
		food: "Food",
		games: "Games",
		health: "Health",
		home: "Home",
		insurance: "Insurance",
		leisure: "Leisure",
		loans: "Loans",
		salary: "Salary",
		shopping: "Shopping",
		taxes: "Taxes",
		transport: "Transport",
		utilities: "Utilities",
	},
	pt: {
		bankFees: "Tarifas",
		education: "Educação",
		food: "Alimentação",
		games: "Jogos",
		health: "Saúde",
		home: "Casa",
		insurance: "Seguro",
		leisure: "Lazer",
		loans: "Empréstimo",
		salary: "Salário",
		shopping: "Compras",
		taxes: "Impostos",
		transport: "Transporte",
		utilities: "Contas",
	},
};
const LANGUAGE_BY_COUNTRY: Record<string, "en" | "pt"> = { AO: "pt", BR: "pt", MZ: "pt", PT: "pt" };
// Transfers, card payments and unclassified entries are deliberately absent: they are not spending categories.
// The longest matching prefix wins, so a specific category overrides its family.
const KEY_BY_PREFIX: Record<string, TagKey> = {
	BANK_FEES: "bankFees",
	ENTERTAINMENT: "leisure",
	ENTERTAINMENT_VIDEO_GAMES: "games",
	FOOD_AND_DRINK: "food",
	GENERAL_MERCHANDISE: "shopping",
	GENERAL_SERVICES_EDUCATION: "education",
	GENERAL_SERVICES_INSURANCE: "insurance",
	GOVERNMENT_AND_NON_PROFIT_TAX_PAYMENT: "taxes",
	HOME_IMPROVEMENT: "home",
	INCOME_WAGES: "salary",
	LOAN_PAYMENTS_OTHER_PAYMENT: "loans",
	MEDICAL: "health",
	RENT_AND_UTILITIES: "utilities",
	TRANSPORTATION: "transport",
};
const PREFIXES = Object.keys(KEY_BY_PREFIX).sort((a, b) => b.length - a.length);

export const tagLanguage = (country: string | null | undefined) =>
	LANGUAGE_BY_COUNTRY[(country ?? "").toUpperCase()] ?? "en";

/** Tags for a provider category in the language of the user's country; none when the category is not a spending one. */
export function categoryTags(categoryRef: string | null | undefined, country: string | null | undefined) {
	const ref = categoryRef?.trim().toUpperCase();
	if (!ref) return [];
	const prefix = PREFIXES.find(candidate => ref === candidate || ref.startsWith(`${candidate}_`));
	return prefix ? [LABELS[tagLanguage(country)][KEY_BY_PREFIX[prefix]]] : [];
}
