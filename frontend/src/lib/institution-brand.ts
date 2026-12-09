/**
 * Visual identity of financial institutions: card art, accent color and logo. Cards and accounts carry only the
 * institution's name, so brands are matched by name (canonical name, aliases, nickname) and unknown institutions get
 * a stable color derived from their name.
 */
export interface InstitutionBrand {
	/** Accent used by avatars, chips and highlights. */
	color: string;
	/** Credit card face background. */
	cardArt: string;
	id: string;
	/** Institution base CNPJ/ISPB, the key of its logo in `logos-bancos-br`; absent when there is no logo. */
	ispb?: string;
	/** Whole words or phrases (normalized) that identify the institution. */
	matchers: string[];
	name: string;
}

const LOGO_BASE_URL = "https://cdn.jsdelivr.net/npm/logos-bancos-br@0.8.6/logos/png";

export const INSTITUTION_BRANDS: InstitutionBrand[] = [
	{
		cardArt: "linear-gradient(135deg,#b04bf2 0%,#7a12c9 45%,#4a0784 100%)",
		color: "#a855f7",
		id: "nubank",
		ispb: "18236120",
		matchers: ["nubank", "nu pagamentos", "nu bank", "nu financeira"],
		name: "Nubank",
	},
	{
		cardArt: "linear-gradient(135deg,#ff9a3c 0%,#ff6a00 50%,#c94400 100%)",
		color: "#ff7a1a",
		id: "inter",
		ispb: "00416968",
		matchers: ["banco inter", "inter"],
		name: "Inter",
	},
	{
		cardArt: "linear-gradient(135deg,#4a4a56 0%,#24242c 50%,#0e0e12 100%)",
		color: "#fbbf24",
		id: "xp",
		ispb: "02332886",
		matchers: ["xp investimentos", "banco xp", "xp"],
		name: "XP",
	},
	{
		cardArt: "linear-gradient(135deg,#5b6270 0%,#2b2f38 55%,#14161b 100%)",
		color: "#9ca3af",
		id: "c6",
		ispb: "31872495",
		matchers: ["c6 bank", "banco c6", "c6"],
		name: "C6 Bank",
	},
	{
		cardArt: "linear-gradient(135deg,#ff9a45 0%,#ec7000 50%,#1a2a7a 100%)",
		color: "#fb923c",
		id: "itau",
		ispb: "60701190",
		matchers: ["itau unibanco", "itau", "personnalite", "iti"],
		name: "Itaú",
	},
	{
		cardArt: "linear-gradient(135deg,#4a90e2 0%,#005ca9 55%,#003a6c 100%)",
		color: "#60a5fa",
		id: "caixa",
		ispb: "00360305",
		matchers: ["caixa economica federal", "caixa economica", "caixa", "cef"],
		name: "Caixa",
	},
	{
		cardArt: "linear-gradient(135deg,#ff4d6d 0%,#cc092f 50%,#7a0019 100%)",
		color: "#f43f5e",
		id: "bradesco",
		ispb: "60746948",
		matchers: ["bradesco", "next"],
		name: "Bradesco",
	},
	{
		cardArt: "linear-gradient(135deg,#ffe066 0%,#f5c400 40%,#1b3f91 100%)",
		color: "#facc15",
		id: "banco-do-brasil",
		ispb: "00000000",
		matchers: ["banco do brasil", "bb"],
		name: "Banco do Brasil",
	},
	{
		cardArt: "linear-gradient(135deg,#ff5a4e 0%,#ec0000 50%,#8a0000 100%)",
		color: "#ef4444",
		id: "santander",
		ispb: "90400888",
		matchers: ["santander"],
		name: "Santander",
	},
	{
		cardArt: "linear-gradient(135deg,#2a4b8d 0%,#0b2559 55%,#05122e 100%)",
		color: "#3b82f6",
		id: "btg",
		ispb: "30306294",
		matchers: ["btg pactual", "btg"],
		name: "BTG Pactual",
	},
	{
		cardArt: "linear-gradient(135deg,#4ade80 0%,#00a651 50%,#005a2b 100%)",
		color: "#22c55e",
		id: "original",
		ispb: "92894922",
		matchers: ["banco original", "original"],
		name: "Original",
	},
	{
		cardArt: "linear-gradient(135deg,#ffe14d 0%,#ffc800 45%,#1aa36f 120%)",
		color: "#facc15",
		id: "pagbank",
		ispb: "08561701",
		matchers: ["pagbank", "pagseguro", "pag seguro"],
		name: "PagBank",
	},
	{
		cardArt: "linear-gradient(135deg,#4cc3ff 0%,#009ee3 50%,#005b8a 100%)",
		color: "#38bdf8",
		id: "mercado-pago",
		ispb: "10573521",
		matchers: ["mercado pago", "mercadopago"],
		name: "Mercado Pago",
	},
	{
		cardArt: "linear-gradient(135deg,#5ef0ff 0%,#00b4d8 50%,#0a3d62 100%)",
		color: "#22d3ee",
		id: "neon",
		ispb: "20855875",
		matchers: ["neon"],
		name: "Neon",
	},
	{
		cardArt: "linear-gradient(135deg,#5be584 0%,#11c76f 50%,#087a42 100%)",
		color: "#22c55e",
		id: "picpay",
		ispb: "22896431",
		matchers: ["picpay", "pic pay"],
		name: "PicPay",
	},
	{
		cardArt: "linear-gradient(135deg,#2dd4bf 0%,#00a091 50%,#003641 100%)",
		color: "#14b8a6",
		id: "sicoob",
		ispb: "02038232",
		matchers: ["sicoob", "bancoob"],
		name: "Sicoob",
	},
	{
		cardArt: "linear-gradient(135deg,#86efac 0%,#3fa110 50%,#1f5c08 100%)",
		color: "#4ade80",
		id: "sicredi",
		ispb: "01181521",
		matchers: ["sicredi"],
		name: "Sicredi",
	},
	{
		cardArt: "linear-gradient(135deg,#60a5fa 0%,#0060a8 55%,#002e5d 100%)",
		color: "#3b82f6",
		id: "banrisul",
		ispb: "92702067",
		matchers: ["banrisul"],
		name: "Banrisul",
	},
	{
		cardArt: "linear-gradient(135deg,#3a3f5c 0%,#1d2140 55%,#0c0e1f 100%)",
		color: "#d4af37",
		id: "safra",
		ispb: "58160789",
		matchers: ["safra"],
		name: "Safra",
	},
	{
		cardArt: "linear-gradient(135deg,#38bdf8 0%,#0284c7 55%,#0c2d48 100%)",
		color: "#38bdf8",
		id: "pan",
		ispb: "59285411",
		matchers: ["banco pan", "pan"],
		name: "Banco Pan",
	},
	{
		cardArt: "linear-gradient(135deg,#3b82f6 0%,#1e40af 55%,#0b1a4a 100%)",
		color: "#2dd4bf",
		id: "bv",
		ispb: "59588111",
		matchers: ["banco bv", "votorantim", "bv"],
		name: "BV",
	},
	{
		cardArt: "linear-gradient(135deg,#60a5fa 0%,#1d4ed8 55%,#0b1f5c 100%)",
		color: "#60a5fa",
		id: "digio",
		ispb: "27098060",
		matchers: ["digio"],
		name: "Digio",
	},
	{
		cardArt: "linear-gradient(135deg,#22d3ee 0%,#0e7490 55%,#083344 100%)",
		color: "#22d3ee",
		id: "agibank",
		ispb: "10664513",
		matchers: ["agibank"],
		name: "Agibank",
	},
	{
		cardArt: "linear-gradient(135deg,#ffe600 0%,#f7c600 50%,#3d2a00 130%)",
		color: "#facc15",
		id: "will-bank",
		matchers: ["will bank", "willbank"],
		name: "Will Bank",
	},
	{
		cardArt: "linear-gradient(135deg,#b7f28d 0%,#9fe870 40%,#163300 100%)",
		color: "#9fe870",
		id: "wise",
		ispb: "40571694",
		matchers: ["wise"],
		name: "Wise",
	},
	{
		cardArt: "linear-gradient(135deg,#60a5fa 0%,#056dae 55%,#002d72 100%)",
		color: "#60a5fa",
		id: "citi",
		ispb: "33479023",
		matchers: ["citibank", "citi"],
		name: "Citi",
	},
	{
		cardArt: "linear-gradient(135deg,#34d399 0%,#00a868 55%,#00452b 100%)",
		color: "#34d399",
		id: "stone",
		ispb: "16501555",
		matchers: ["stone"],
		name: "Stone",
	},
	{
		cardArt: "linear-gradient(135deg,#fb7185 0%,#e11d48 55%,#4c0519 100%)",
		color: "#fb7185",
		id: "cora",
		ispb: "37880206",
		matchers: ["cora"],
		name: "Cora",
	},
	{
		cardArt: "linear-gradient(135deg,#fde047 0%,#eab308 55%,#422006 100%)",
		color: "#facc15",
		id: "99pay",
		ispb: "24313102",
		matchers: ["99pay", "99 pay"],
		name: "99Pay",
	},
	{
		cardArt: "linear-gradient(135deg,#ff6b6b 0%,#ea1d2c 55%,#5c0a10 100%)",
		color: "#f87171",
		id: "ifood",
		ispb: "19468242",
		matchers: ["ifood pago", "ifood"],
		name: "iFood Pago",
	},
	{
		cardArt: "linear-gradient(135deg,#fb923c 0%,#ea580c 55%,#431407 100%)",
		color: "#fb923c",
		id: "genial",
		ispb: "45246410",
		matchers: ["genial"],
		name: "Genial",
	},
	{
		cardArt: "linear-gradient(135deg,#93c5fd 0%,#1d4ed8 55%,#172554 100%)",
		color: "#60a5fa",
		id: "daycoval",
		ispb: "62232889",
		matchers: ["daycoval"],
		name: "Daycoval",
	},
	{
		cardArt: "linear-gradient(135deg,#93c5fd 0%,#2563eb 55%,#172554 100%)",
		color: "#60a5fa",
		id: "mercantil",
		ispb: "17184037",
		matchers: ["mercantil"],
		name: "Mercantil",
	},
	{
		cardArt: "linear-gradient(135deg,#f9a8d4 0%,#db2777 55%,#500724 100%)",
		color: "#f472b6",
		id: "livelo",
		matchers: ["livelo"],
		name: "Livelo",
	},
	{
		cardArt: "linear-gradient(135deg,#fde68a 0%,#f0b90b 50%,#1e2026 100%)",
		color: "#facc15",
		id: "binance",
		matchers: ["binance"],
		name: "Binance",
	},
	{
		cardArt: "linear-gradient(135deg,#fdba74 0%,#f97316 55%,#431407 100%)",
		color: "#fb923c",
		id: "smiles",
		matchers: ["smiles"],
		name: "Smiles",
	},
	{
		cardArt: "linear-gradient(135deg,#fca5a5 0%,#dc2626 55%,#450a0a 100%)",
		color: "#f87171",
		id: "esfera",
		matchers: ["esfera"],
		name: "Esfera",
	},
];

/** Lowercase, accent-free words separated by single spaces. */
export function normalizeInstitutionName(value: string) {
	return value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
}

/** First known brand whose matcher appears as whole words in one of the names, tried in order. */
export function findInstitutionBrand(...names: (string | null | undefined)[]): InstitutionBrand | undefined {
	for (const name of names) {
		if (!name?.trim()) continue;
		const padded = ` ${normalizeInstitutionName(name)} `;
		const brand = INSTITUTION_BRANDS.find(candidate =>
			candidate.matchers.some(matcher => padded.includes(` ${matcher} `)),
		);
		if (brand) return brand;
	}
	return undefined;
}

export function institutionLogoUrl(brand: Pick<InstitutionBrand, "ispb"> | undefined) {
	return brand?.ispb ? `${LOGO_BASE_URL}/${brand.ispb}.png` : undefined;
}

/** Stable hue for a name, so an unknown institution keeps its color across renders and sessions. */
function nameHue(name: string) {
	let hash = 0;
	for (const char of normalizeInstitutionName(name)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return hash % 360;
}

export interface ResolvedInstitutionBrand {
	cardArt: string;
	color: string;
	/** Known brand name, or the first given name. */
	label: string;
	logoUrl?: string;
}

/** Brand of the first matching name, or a generated identity for the first non-empty name. */
export function resolveInstitutionBrand(...names: (string | null | undefined)[]): ResolvedInstitutionBrand {
	const brand = findInstitutionBrand(...names);
	if (brand) {
		return {
			cardArt: brand.cardArt,
			color: brand.color,
			label: brand.name,
			logoUrl: institutionLogoUrl(brand),
		};
	}
	const label = names.find(name => name?.trim())?.trim() ?? "";
	const hue = nameHue(label || "zaimu");
	return {
		cardArt: `linear-gradient(135deg,oklch(0.62 0.16 ${hue}) 0%,oklch(0.42 0.14 ${hue}) 50%,oklch(0.24 0.08 ${hue}) 100%)`,
		color: `oklch(0.75 0.15 ${hue})`,
		label,
	};
}
