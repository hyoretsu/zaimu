import { type RgbaImage, type TextBox, toNormalizedTensor } from "./image";

const imageNetMean = [0.485, 0.456, 0.406] as const;
const imageNetStd = [0.229, 0.224, 0.225] as const;
const binaryThreshold = 0.3;
const minimumScore = 0.6;
const minimumSide = 3;
const unclipRatio = 1.5;

/** Network sides must be multiples of 32; the longest side is capped to bound memory and time. */
export function detectionSize(image: RgbaImage, maxSide: number) {
	const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
	const round = (side: number) => Math.max(32, Math.round((side * scale) / 32) * 32);
	return { height: round(image.height), width: round(image.width) };
}

export function detectionInput(image: RgbaImage, maxSide: number) {
	const { height, width } = detectionSize(image, maxSide);
	return { height, tensor: toNormalizedTensor(image, width, height, imageNetMean, imageNetStd), width };
}

/**
 * DB post-processing for horizontal text: the probability map is binarised, each connected region becomes a
 * box and is grown back by the PaddleOCR "unclip" distance (the network predicts shrunken text kernels).
 * Boxes are returned in the coordinates of the original image.
 */
export function detectionBoxes(
	probabilities: Float32Array,
	mapWidth: number,
	mapHeight: number,
	image: RgbaImage,
): TextBox[] {
	const visited = new Uint8Array(mapWidth * mapHeight);
	const stack = new Int32Array(mapWidth * mapHeight);
	const scaleX = image.width / mapWidth;
	const scaleY = image.height / mapHeight;
	const boxes: TextBox[] = [];
	for (let start = 0; start < visited.length; start++) {
		if (visited[start] || probabilities[start]! <= binaryThreshold) continue;
		let top = mapHeight;
		let bottom = 0;
		let left = mapWidth;
		let right = 0;
		let sum = 0;
		let count = 0;
		let size = 0;
		stack[size++] = start;
		visited[start] = 1;
		while (size > 0) {
			const index = stack[--size]!;
			const x = index % mapWidth;
			const y = (index - x) / mapWidth;
			sum += probabilities[index]!;
			count++;
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
			for (const [dx, dy] of [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1],
			] as const) {
				const nx = x + dx;
				const ny = y + dy;
				if (nx < 0 || ny < 0 || nx >= mapWidth || ny >= mapHeight) continue;
				const next = ny * mapWidth + nx;
				if (visited[next] || probabilities[next]! <= binaryThreshold) continue;
				visited[next] = 1;
				stack[size++] = next;
			}
		}
		const width = right - left + 1;
		const height = bottom - top + 1;
		if (Math.min(width, height) < minimumSide || sum / count < minimumScore) continue;
		const grow = (width * height * unclipRatio) / (2 * (width + height));
		boxes.push({
			bottom: Math.min(image.height, (bottom + 1 + grow) * scaleY),
			left: Math.max(0, (left - grow) * scaleX),
			right: Math.min(image.width, (right + 1 + grow) * scaleX),
			top: Math.max(0, (top - grow) * scaleY),
		});
	}
	return boxes;
}
