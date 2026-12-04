import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const require = createRequire(import.meta.url);
const runtime = dirname(require.resolve("onnxruntime-web"));
const models = join(dirname(fileURLToPath(import.meta.url)), "ocr-models");

/** Files the OCR fallback loads at runtime, under fixed names so the app works offline (no CDN). */
const assets: Record<string, { file: string; type: string }> = {
	"ocr/ort/ort-wasm-simd-threaded.mjs": {
		file: join(runtime, "ort-wasm-simd-threaded.mjs"),
		type: "text/javascript",
	},
	"ocr/ort/ort-wasm-simd-threaded.wasm": {
		file: join(runtime, "ort-wasm-simd-threaded.wasm"),
		type: "application/wasm",
	},
	"ocr/paddle/det.onnx": { file: join(models, "det.onnx"), type: "application/octet-stream" },
	"ocr/paddle/dict.txt": { file: join(models, "dict.txt"), type: "text/plain; charset=utf-8" },
	"ocr/paddle/rec.onnx": { file: join(models, "rec.onnx"), type: "application/octet-stream" },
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
