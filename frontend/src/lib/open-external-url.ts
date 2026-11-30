import { isTauri } from "@tauri-apps/api/core";

/** Opens an external URL in the system browser inside Tauri, or navigates the current tab on the web. */
export async function openExternalUrl(href: string) {
	if (isTauri()) {
		const { openUrl } = await import("@tauri-apps/plugin-opener");
		await openUrl(href);
		return;
	}
	window.location.assign(href);
}
