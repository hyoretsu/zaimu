export const OTP_LENGTH = 6;

export const emptyDigits = () => Array<string>(OTP_LENGTH).fill("");

/**
 * Applies what a box received: one typed digit, a replacement over an existing one, or a whole code
 * from paste/autofill, which spills into the following boxes.
 */
export const writeDigits = (digits: string[], index: number, raw: string) => {
	let typed = raw.replace(/\D/g, "");
	const current = digits[index];
	if (current && typed.length === 2) typed = typed.startsWith(current) ? typed.slice(1) : typed.slice(0, 1);
	const next = [...digits];
	if (!typed) {
		next[index] = "";
		return { focus: index, next };
	}
	// A complete code always starts at the first box, wherever it was pasted.
	let position = typed.length >= OTP_LENGTH ? 0 : index;
	for (const digit of typed) {
		if (position >= OTP_LENGTH) break;
		next[position++] = digit;
	}
	return { focus: Math.min(position, OTP_LENGTH - 1), next };
};
