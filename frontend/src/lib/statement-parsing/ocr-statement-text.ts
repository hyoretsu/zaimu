import type { InferenceSession, Tensor } from "onnxruntime-web";
import type { PDFParse } from "pdf-parse";
import { detectionBoxes, detectionInput } from "./paddle-ocr/detection";
import type { RgbaImage } from "./paddle-ocr/image";
import { boxesToLines, type RecognizedBox } from "./paddle-ocr/lines";
import { ctcDecode, recognitionInput } from "./paddle-ocr/recognition";

type Ort = typeof import("onnxruntime-web");

interface Engine {
	detection: InferenceSession;
	dictionary: string[];
	ort: Ort;
	recognition: InferenceSession;
}

let engine: Promise<Engine> | undefined;

const assetUrl = (path: string) => new URL(`${import.meta.env.BASE_URL}${path}`, location.href).href;
// Statements are rendered large for the crops the recogniser reads; the detector sees a smaller copy of it.
const renderScale = 3;
const detectionMaxSide = 1280;

/** Loaded on first use only. Runtime, models and dictionary are served from this origin, so it works offline. */
function loadEngine() {
	engine ??= (async () => {
		const ort = await import("onnxruntime-web/wasm");
		ort.env.wasm.wasmPaths = {
			mjs: assetUrl("ocr/ort/ort-wasm-simd-threaded.mjs"),
			wasm: assetUrl("ocr/ort/ort-wasm-simd-threaded.wasm"),
		};
		// Inference runs in a worker so a page of recognition never freezes the interface.
		ort.env.wasm.proxy = true;
		const create = (file: string) =>
			ort.InferenceSession.create(assetUrl(`ocr/paddle/${file}`), { executionProviders: ["wasm"] });
		const [detection, recognition, dictionary] = await Promise.all([
			create("det.onnx"),
			create("rec.onnx"),
			fetch(assetUrl("ocr/paddle/dict.txt")).then(response => response.text()),
		]);
		return { detection, dictionary: dictionary.replace(/\n$/u, "").split("\n"), ort, recognition };
	})().catch(error => {
		engine = undefined;
		throw error;
	});
	return engine;
}

const output = (session: InferenceSession, results: InferenceSession.OnnxValueMapType) =>
	results[session.outputNames[0]!] as Tensor;

async function recognizePage({ detection, dictionary, ort, recognition }: Engine, image: RgbaImage) {
	const input = detectionInput(image, detectionMaxSide);
	const map = output(
		detection,
		await detection.run({
			[detection.inputNames[0]!]: new ort.Tensor("float32", input.tensor, [
				1,
				3,
				input.height,
				input.width,
			]),
		}),
	);
	const boxes = detectionBoxes(map.data as Float32Array, input.width, input.height, image);
	const recognized: RecognizedBox[] = [];
	// One line at a time: a single session, and memory stays bounded for large statements.
	for (const box of boxes) {
		const line = recognitionInput(image, box);
		const scores = output(
			recognition,
			await recognition.run({
				[recognition.inputNames[0]!]: new ort.Tensor("float32", line.tensor, [
					1,
					3,
					line.height,
					line.width,
				]),
			}),
		);
		const [, steps, classes] = scores.dims as [number, number, number];
		recognized.push({ ...box, text: ctcDecode(scores.data as Float32Array, steps, classes, dictionary) });
	}
	return boxesToLines(recognized);
}

/**
 * Renders the given pages (1-based) of the open document and reads them with PaddleOCR on this device, so
 * garbled font maps are bypassed. Table cells are rejoined into one line per row, the layout of the text layer.
 */
export async function ocrStatementText(parser: PDFParse, pages: number[]) {
	// With `imageBuffer` PDF.js hands back the raw RGBA pixels of each page, no image decoding needed.
	const rendered = await parser.getScreenshot({
		imageBuffer: true,
		imageDataUrl: false,
		partial: pages,
		scale: renderScale,
	});
	const loaded = await loadEngine();
	const lines: string[] = [];
	for (const page of rendered.pages) {
		const pixels = new Uint8ClampedArray(page.data.buffer, page.data.byteOffset, page.data.byteLength);
		const width = Math.floor(page.width);
		lines.push(
			...(await recognizePage(loaded, { data: pixels, height: pixels.length / 4 / width, width })),
		);
	}
	return lines.join("\n");
}
