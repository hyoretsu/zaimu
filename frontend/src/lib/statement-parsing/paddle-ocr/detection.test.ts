import { expect, test } from "bun:test";
import { detectionBoxes, detectionSize } from "./detection";

const image = (width: number, height: number) => ({ data: new Uint8ClampedArray(0), height, width });

test("caps the longest side and rounds both sides to multiples of 32", () => {
	expect(detectionSize(image(1785, 2526), 1280)).toEqual({ height: 1280, width: 896 });
	expect(detectionSize(image(100, 50), 1280)).toEqual({ height: 64, width: 96 });
});

test("turns each connected text region into a grown box in image coordinates", () => {
	const map = new Float32Array(64 * 64);
	for (let y = 20; y < 26; y++) for (let x = 10; x < 40; x++) map[y * 64 + x] = 0.9;
	map[2 * 64 + 2] = 0.9; // a speck, below the minimum size
	const [box, ...rest] = detectionBoxes(map, 64, 64, image(128, 128));
	expect(rest).toHaveLength(0);
	expect(box!.left).toBeLessThan(20);
	expect(box!.right).toBeGreaterThan(80);
	expect(box!.top).toBeLessThan(40);
	expect(box!.bottom).toBeGreaterThan(52);
});
