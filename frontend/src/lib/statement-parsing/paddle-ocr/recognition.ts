import { type RgbaImage, type TextBox, toNormalizedTensor } from "./image";

export const recognitionHeight = 48;
const maxRecognitionWidth = 3200;

/** A text line is rescaled to the model height keeping its aspect ratio; very long lines are squeezed. */
export function recognitionInput(image: RgbaImage, box: TextBox) {
	const ratio = (box.right - box.left) / Math.max(1, box.bottom - box.top);
	const width = Math.min(maxRecognitionWidth, Math.max(16, Math.ceil(recognitionHeight * ratio)));
	return {
		height: recognitionHeight,
		tensor: toNormalizedTensor(image, width, recognitionHeight, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5], box),
		width,
	};
}

/**
 * Greedy CTC decoding. Class 0 is the blank, the following classes are the dictionary lines and the last
 * one is the space character PaddleOCR appends to its dictionary.
 */
export function ctcDecode(
	scores: Float32Array,
	steps: number,
	classes: number,
	dictionary: readonly string[],
) {
	const characters = [...dictionary, " "];
	let text = "";
	let previous = 0;
	for (let step = 0; step < steps; step++) {
		let best = 0;
		for (let index = 1; index < classes; index++)
			if (scores[step * classes + index]! > scores[step * classes + best]!) best = index;
		if (best !== 0 && best !== previous) text += characters[best - 1] ?? "";
		previous = best;
	}
	return text;
}
