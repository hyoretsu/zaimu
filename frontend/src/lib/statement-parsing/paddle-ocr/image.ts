/** Pixels in RGBA order, as returned by `ImageData` and canvas contexts. */
export interface RgbaImage {
	data: Uint8ClampedArray;
	height: number;
	width: number;
}

/** Axis-aligned box in pixels of the image it was detected on. */
export interface TextBox {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * Bilinear resample of `box` (the whole image when omitted) into planar RGB floats, `(pixel / 255 - mean) / std`
 * per channel. The result is laid out as the CHW tensor both PaddleOCR models expect.
 */
export function toNormalizedTensor(
	image: RgbaImage,
	outWidth: number,
	outHeight: number,
	mean: readonly [number, number, number],
	std: readonly [number, number, number],
	box: TextBox = { bottom: image.height, left: 0, right: image.width, top: 0 },
) {
	const plane = outWidth * outHeight;
	const tensor = new Float32Array(3 * plane);
	const scaleX = (box.right - box.left) / outWidth;
	const scaleY = (box.bottom - box.top) / outHeight;
	for (let y = 0; y < outHeight; y++) {
		const sourceY = clamp(box.top + (y + 0.5) * scaleY - 0.5, 0, image.height - 1);
		const y0 = Math.floor(sourceY);
		const y1 = Math.min(y0 + 1, image.height - 1);
		const fy = sourceY - y0;
		for (let x = 0; x < outWidth; x++) {
			const sourceX = clamp(box.left + (x + 0.5) * scaleX - 0.5, 0, image.width - 1);
			const x0 = Math.floor(sourceX);
			const x1 = Math.min(x0 + 1, image.width - 1);
			const fx = sourceX - x0;
			for (let channel = 0; channel < 3; channel++) {
				const at = (row: number, column: number) =>
					image.data[(row * image.width + column) * 4 + channel]!;
				const value =
					(at(y0, x0) * (1 - fx) + at(y0, x1) * fx) * (1 - fy) +
					(at(y1, x0) * (1 - fx) + at(y1, x1) * fx) * fy;
				tensor[channel * plane + y * outWidth + x] = (value / 255 - mean[channel]!) / std[channel]!;
			}
		}
	}
	return tensor;
}
