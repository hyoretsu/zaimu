import { defineConfig } from "@playwright/test";
export default defineConfig({
	expect: { timeout: 120000 },
	outputDir: "/tmp/zaimu-statement-parsing-results",
	testDir: "./tests/browser",
	testMatch: "statement-parsing.spec.ts",
	timeout: 240000,
	use: {
		baseURL: "http://127.0.0.1:55462",
		headless: true,
		launchOptions: { executablePath: process.env.STATEMENT_PARSING_CHROMIUM_PATH },
	},
	webServer: {
		command: "bunx --no-install vite --config vite.single-select.config.ts --configLoader runner",
		env: { PORT: "55462", VITE_PUBLIC_WEB_URL: "" },
		url: "http://127.0.0.1:55462",
	},
	workers: 1,
});
