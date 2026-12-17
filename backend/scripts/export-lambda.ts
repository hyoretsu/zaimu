import { readdir, rm } from "node:fs/promises";

/**
 * Bundles every `src/lambda/*.ts` (one file = one function exporting `handler`) into
 * `out/lambda/<name>/index.mjs`, ready to zip and upload. `@aws-sdk/*` stays external: the Lambda Node runtime
 * ships SDK v3.
 */
const files = (await readdir("src/lambda")).filter(
	file => file.endsWith(".ts") && !file.endsWith(".test.ts"),
);
await rm("out/lambda", { force: true, recursive: true });
const result = await Bun.build({
	entrypoints: files.map(file => `src/lambda/${file}`),
	external: ["@aws-sdk/*"],
	format: "esm",
	minify: true,
	naming: "[name]/index.mjs",
	outdir: "out/lambda",
	target: "node",
});
if (!result.success) {
	console.error(result.logs);
	process.exit(1);
}
for (const output of result.outputs) console.log(`${output.path} ${(output.size / 1024).toFixed(1)} KiB`);
