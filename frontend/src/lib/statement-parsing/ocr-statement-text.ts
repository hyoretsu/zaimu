import type { PDFParse } from "pdf-parse";

let worker: Promise<import("tesseract.js").Worker> | undefined;

const assetUrl = (path: string) => new URL(`${import.meta.env.BASE_URL}${path}`, location.href).href;

/** Loaded on first use only. Worker, wasm core and Portuguese data are served from this origin, so it works offline. */
function loadOcrWorker() {
	worker ??= import("tesseract.js")
		.then(({ createWorker, OEM }) =>
			createWorker("por", OEM.LSTM_ONLY, {
				corePath: assetUrl("ocr/core"),
				langPath: assetUrl("ocr/lang"),
				workerPath: assetUrl("ocr/worker.min.js"),
			}),
		)
		.catch(error => {
			worker = undefined;
			throw error;
		});
	return worker;
}

/** Renders every page of the open document and reads it with OCR, so garbled font maps are bypassed. */
export async function ocrStatementText(parser: PDFParse) {
	const { pages } = await parser.getScreenshot({ imageBuffer: false, imageDataUrl: true, scale: 3 });
	const ocr = await loadOcrWorker();
	const texts: string[] = [];
	// One page at a time: a single worker, and memory stays bounded for large statements.
	for (const page of pages) texts.push((await ocr.recognize(page.dataUrl)).data.text);
	return texts.join("\n");
}
