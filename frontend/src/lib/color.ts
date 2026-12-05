export interface HsvColor {
	hue: number;
	saturation: number;
	value: number;
}

export const isHexColor = (value: string) => /^#[\da-f]{6}$/i.test(value);

const channels = (hex: string) => [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16));
const toHex = (values: number[]) =>
	`#${values
		.map(value =>
			Math.round(Math.min(255, Math.max(0, value)))
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;

/** Accepts `#rgb`, `#rrggbb` or the same without `#`; returns lowercase `#rrggbb` or null. */
export function parseHexColor(raw: string): null | string {
	const value = raw.trim().replace(/^#?/, "#");
	if (/^#[\da-f]{3}$/i.test(value)) {
		return `#${[...value.slice(1)].map(character => character.repeat(2)).join("")}`.toLowerCase();
	}
	return isHexColor(value) ? value.toLowerCase() : null;
}

export function hexToHsv(hex: string): HsvColor {
	const [red, green, blue] = channels(hex).map(channel => channel / 255) as [number, number, number];
	const max = Math.max(red, green, blue);
	const delta = max - Math.min(red, green, blue);
	let hue = 0;
	if (delta > 0) {
		if (max === red) hue = 60 * (((green - blue) / delta) % 6);
		else if (max === green) hue = 60 * ((blue - red) / delta + 2);
		else hue = 60 * ((red - green) / delta + 4);
	}
	return { hue: hue < 0 ? hue + 360 : hue, saturation: max === 0 ? 0 : delta / max, value: max };
}

export function hsvToHex({ hue, saturation, value }: HsvColor): string {
	const chroma = value * saturation;
	const section = (hue % 360) / 60;
	const second = chroma * (1 - Math.abs((section % 2) - 1));
	const match = value - chroma;
	const [red, green, blue] =
		section < 1
			? [chroma, second, 0]
			: section < 2
				? [second, chroma, 0]
				: section < 3
					? [0, chroma, second]
					: section < 4
						? [0, second, chroma]
						: section < 5
							? [second, 0, chroma]
							: [chroma, 0, second];
	return toHex([red!, green!, blue!].map(channel => (channel + match) * 255));
}

function luminance(hex: string) {
	const [red, green, blue] = channels(hex).map(channel => {
		const normalized = channel / 255;
		return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG contrast ratio between two `#rrggbb` colours. */
export function contrastRatio(first: string, second: string) {
	const [a, b] = [luminance(first), luminance(second)];
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Blends `foreground` over `background` with the given foreground opacity. */
export function mixHex(foreground: string, background: string, opacity: number) {
	const back = channels(background);
	return toHex(
		channels(foreground).map((channel, index) => channel * opacity + back[index]! * (1 - opacity)),
	);
}

/** Moves `hex` toward white or black (whichever helps) until it reaches `ratio` against `background`. */
export function ensureContrast(hex: string, background: string, ratio: number) {
	if (contrastRatio(hex, background) >= ratio) return hex;
	const target = luminance(background) > 0.18 ? "#000000" : "#ffffff";
	for (let step = 1; step <= 20; step++) {
		const candidate = mixHex(target, hex, step / 20);
		if (contrastRatio(candidate, background) >= ratio) return candidate;
	}
	return target;
}
