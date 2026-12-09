/**
 * Anti-hallucination check: the model never computes money, so every number in its answer must already appear in
 * a tool result (or in what the user wrote / the arguments the model passed to a tool). Numbers are compared
 * after normalising pt-BR ("1.234,56") and en-US ("1,234.56") notation and ignoring sign.
 */

const tokenPattern = /\d+(?:[.,]\d+)*/g;
const listMarker = /^\s*(?:[-*]\s*)?\d+[.)]\s+/gm;

const canonical = (value: number) => String(Math.round(Math.abs(value) * 1e4) / 1e4);

/** Every plausible reading of one token (an ambiguous "1.234" is both 1234 and 1.234). */
const readings = (token: string): string[] => {
	const dots = token.split(".").length - 1;
	const commas = token.split(",").length - 1;
	if (!dots && !commas) return [canonical(Number(token))];
	if (dots && commas) {
		const decimal = token.lastIndexOf(".") > token.lastIndexOf(",") ? "." : ",";
		const thousands = decimal === "." ? "," : ".";
		return [canonical(Number(token.split(thousands).join("").replace(decimal, ".")))];
	}
	const separator = dots ? "." : ",";
	const count = dots || commas;
	const asThousands = Number(token.split(separator).join(""));
	if (count > 1) return [canonical(asThousands)];
	const [, fraction = ""] = token.split(separator);
	const asDecimal = Number(token.replace(separator, "."));
	return fraction.length === 3 ? [canonical(asThousands), canonical(asDecimal)] : [canonical(asDecimal)];
};

/** Tokens found in free text, each with its candidate readings. */
export const extractNumberReadings = (text: string): { readings: string[]; token: string }[] =>
	[...text.replace(listMarker, "").matchAll(tokenPattern)].map(([token]) => ({
		readings: readings(token),
		token,
	}));

/** Adds every number reachable in `value` (JSON numbers, and digits inside strings such as dates and decimals). */
export const collectAllowedNumbers = (value: unknown, allowed: Set<string> = new Set()): Set<string> => {
	if (typeof value === "number" && Number.isFinite(value)) {
		allowed.add(canonical(value));
		allowed.add(canonical(Math.round(Math.abs(value) * 100) / 100));
	} else if (typeof value === "string") {
		for (const { readings: options } of extractNumberReadings(value))
			for (const option of options) allowed.add(option);
		// "1234.50" style strings also match their 2-decimal rendering.
		const plain = Number(value);
		if (value.trim() && Number.isFinite(plain)) allowed.add(canonical(Math.round(plain * 100) / 100));
	} else if (Array.isArray(value)) for (const item of value) collectAllowedNumbers(item, allowed);
	else if (value && typeof value === "object")
		for (const item of Object.values(value)) collectAllowedNumbers(item, allowed);
	return allowed;
};

/** Tokens of `answer` that match no allowed number. */
export const unsupportedNumbers = (answer: string, allowed: Set<string>): string[] => [
	...new Set(
		extractNumberReadings(answer)
			.filter(({ readings: options }) => !options.some(option => allowed.has(option)))
			.map(({ token }) => token),
	),
];
