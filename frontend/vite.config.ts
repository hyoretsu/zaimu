import "dotenv/config";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type ProxyOptions } from "vite";
import { ocrAssetsPlugin } from "./vite.ocr-assets";

const host = process.env.TAURI_DEV_HOST || "0.0.0.0";
const port = Number(process.env.PORT || 5173);

// API_PROXY_TARGET points the local app at a remote API through this dev server: requests stay same-origin, so
// neither the remote CORS list nor its cookie domain has to know localhost. The Origin header is rewritten to the
// API's own origin, which Better Auth always trusts.
const apiProxyTarget = process.env.API_PROXY_TARGET?.replace(/\/$/, "");
if (apiProxyTarget) process.env.VITE_API_URL = `http://localhost:${port}/api`;
const apiProxy: Record<string, ProxyOptions> | undefined = apiProxyTarget
	? {
			"/api": {
				changeOrigin: true,
				configure: proxy => {
					proxy.on("proxyReq", request =>
						request.setHeader("origin", new URL(apiProxyTarget).origin),
					);
				},
				cookieDomainRewrite: { "*": "" },
				rewrite: path => path.replace(/^\/api/, ""),
				target: apiProxyTarget,
				ws: true,
			},
		}
	: undefined;

const publicWebUrl = process.env.VITE_PUBLIC_WEB_URL ? new URL(process.env.VITE_PUBLIC_WEB_URL) : undefined;

// Vite owns the local dev-server port. The reverse proxy terminates TLS on 443,
// so only the browser-facing HMR connection uses the public HTTPS port.
const hmr = publicWebUrl
	? {
			clientPort: Number(publicWebUrl.port || (publicWebUrl.protocol === "https:" ? 443 : 80)),
			host: publicWebUrl.hostname,
			protocol: publicWebUrl.protocol === "https:" ? "wss" : "ws",
		}
	: undefined;

const resilientHmrPlugin = {
	name: "resilient-vite-hmr",
	transformIndexHtml: {
		handler: (html: string) =>
			html.replace(
				"<head>",
				'<head><script type="module" src="/src/dev/resilient-vite-hmr.ts"></script>',
			),
		order: "post" as const,
	},
};

export default defineConfig(({ command }) => ({
	build: {
		minify: process.env.TAURI_ENV_DEBUG ? false : "esbuild",
		rolldownOptions: {
			output: {
				// Stable vendor chunks: cached across deploys and fetched in parallel with the entry.
				codeSplitting: {
					groups: [
						{
							name: "vendor-react",
							priority: 40,
							test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
						},
						{ name: "vendor-tanstack", priority: 30, test: /node_modules[\\/]@tanstack[\\/]/ },
						{
							name: "vendor-i18n",
							priority: 20,
							test: /node_modules[\\/](?:i18next|i18next-browser-languagedetector|react-i18next)[\\/]/,
						},
						{
							name: "vendor-ui",
							priority: 10,
							test: /node_modules[\\/](?:@radix-ui|radix-ui|@floating-ui|react-remove-scroll|aria-hidden)[\\/]/,
						},
					],
				},
			},
		},
		sourcemap: !!process.env.TAURI_ENV_DEBUG,
		target: "es2022",
	},
	clearScreen: false,
	envPrefix: ["VITE_", "TAURI_"],
	plugins: [
		...(command === "serve" ? [resilientHmrPlugin] : []),
		TanStackRouterVite({ autoCodeSplitting: true, routeFileIgnorePattern: "^components$" }),
		react(),
		tailwindcss(),
		ocrAssetsPlugin(),
	],
	resolve: {
		alias: {
			"@": resolve(import.meta.dirname, "./src"),
		},
	},
	server: {
		allowedHosts: ["vite.hyoretsu.com", publicWebUrl?.hostname].filter((hostname): hostname is string =>
			Boolean(hostname),
		),
		hmr,
		host,
		port,
		proxy: apiProxy,
		strictPort: true,
		watch: {
			ignored: ["**/src-tauri/**"],
			// The dev container bind-mounts the repository: inotify events are lost in write bursts
			// (SDK generation, git stash/apply) and after delete+recreate, leaving Vite serving stale
			// modules. Polling is immune to both. Set VITE_WATCH_POLLING=false to use native events.
			...(process.env.VITE_WATCH_POLLING === "false"
				? {}
				: { binaryInterval: 1000, interval: 500, usePolling: true }),
		},
	},
}));
