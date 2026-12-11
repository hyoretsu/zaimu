export const digits = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);

/** Applies a provider mask such as `000.000.000-00`, where each `0` takes the next digit. */
export function applyMask(value: string, mask: string) {
	let index = 0;
	let result = "";
	for (const char of mask) {
		if (index >= value.length) break;
		if (char === "0") result += value[index++];
		else result += char;
	}
	return result;
}
