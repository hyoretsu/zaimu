import { isTauri } from "@tauri-apps/api/core";

export interface PendingUpdate {
	install: () => Promise<void>;
	version: string;
}

/** In-app updates only exist in the Tauri desktop shell (never mobile, never the browser). */
export const canUpdateNatively = () => isTauri() && !/android|iphone|ipad/i.test(navigator.userAgent);

/** Returns the available release, or null when up to date. Rejects when the build has no updater config. */
export async function checkNativeUpdate(): Promise<PendingUpdate | null> {
	const { check } = await import("@tauri-apps/plugin-updater");
	const update = await check();
	if (!update) return null;

	return {
		install: async () => {
			await update.downloadAndInstall();
			const { relaunch } = await import("@tauri-apps/plugin-process");
			await relaunch();
		},
		version: update.version,
	};
}

const LAUNCH_CHECK_TIMEOUT_MS = 5000;

/**
 * Runs before the UI mounts: installs a pending release and relaunches without asking, so the user never
 * sees an outdated build. Any failure (offline, no updater config, bad download) resolves quietly and the
 * app starts normally; the banner remains the fallback for later checks.
 */
export async function installUpdateBeforeLaunch(root: HTMLElement): Promise<void> {
	if (!canUpdateNatively()) return;

	try {
		const { check } = await import("@tauri-apps/plugin-updater");
		const update = await check({ timeout: LAUNCH_CHECK_TIMEOUT_MS });
		if (!update) return;

		root.textContent = `Atualizando para a versão ${update.version}...`;
		root.style.cssText =
			"display:grid;min-height:100vh;place-items:center;font-family:system-ui,sans-serif";
		await update.downloadAndInstall();
		const { relaunch } = await import("@tauri-apps/plugin-process");
		await relaunch();
		// Windows exits inside the installer; keep the splash until the process goes away.
		await new Promise(() => {});
	} catch {
		root.textContent = "";
		root.removeAttribute("style");
	}
}
