import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Plugin } from "vite";

const require = createRequire(import.meta.url);
const tesseract = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(
	createRequire(join(tesseract, "package.json")).resolve("tesseract.js-core/package.json"),
);
const language = dirname(require.resolve("@tesseract.js-data/por/package.json"));

/** Files the OCR fallback loads at runtime, under fixed names so the app works offline (no CDN). */
const assets: Record<string, { file: string; type: string }> = {
	"ocr/core/tesseract-core-lstm.wasm.js": {
		file: join(core, "tesseract-core-lstm.wasm.js"),
		type: "text/javascript",
	},
	"ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js": {
		file: join(core, "tesseract-core-relaxedsimd-lstm.wasm.js"),
		type: "text/javascript",
	},
	"ocr/core/tesseract-core-simd-lstm.wasm.js": {
		file: join(core, "tesseract-core-simd-lstm.wasm.js"),
		type: "text/javascript",
	},
	"ocr/lang/por.traineddata.gz": {
		file: join(language, "4.0.0_best_int/por.traineddata.gz"),
		type: "application/octet-stream",
	},
	"ocr/worker.min.js": { file: join(tesseract, "dist/worker.min.js"), type: "text/javascript" },
};

export const ocrAssetsPlugin = (): Plugin => ({
	configureServer(server) {
		server.middlewares.use(async (request, response, next) => {
			const asset = assets[(request.url ?? "").split("?")[0]!.replace(/^\//u, "")];
			if (!asset) return next();
			response.setHeader("content-type", asset.type);
			response.end(await readFile(asset.file));
		});
	},
	async generateBundle() {
		for (const [fileName, { file }] of Object.entries(assets))
			this.emitFile({ fileName, source: await readFile(file), type: "asset" });
	},
	name: "ocr-assets",
});
